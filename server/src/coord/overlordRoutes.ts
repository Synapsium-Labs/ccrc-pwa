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
import {
  OVERLORD_PROJECT, parseAccountSetBody, parseDesignateBody, parseModelBody, parseRebindBody,
  type DesignateBody, type OverlordModelClass, type RebindSaw, type SettleFact,
} from '../../../shared/overlord-designation.js';
import type { OverlordLanePort } from '../continuity/renewalActs.js';
import { writeRefusalLasts, type BeforeRenewAnswer } from '../continuity/renewalPreCall.js';
import type { Roster } from '../../../shared/roster.js';
import { workspaceId } from '../../../shared/slug.js';
import type { AccountGate } from '../accounts/gate.js';
import type { CallerIdentity, ConsoleCaller, RecordedActor } from '../auth/callerIdentity.js';
import type { ActorFlags } from '../ccdargv.js';
import type { SessionHost } from '../continuity/sessionHost.js';
import { projectHome, type AccountLimits } from '../limits.js';
import { poolRostered, type parsePoolAnswer } from '../poolrule.js';
import { refuseRoute } from '../refuse.js';
import { shareFor, type SharesRead } from '../shares.js';
import type { Clock, Entropy } from '../time/ports.js';
import type { CoordStore } from './store.js';
import type { CoordRoutesHandle } from './routes.js';
import type { AuthorityAppendError } from './overlordAuthorityJournal.js';
import type { AuthorityState } from './overlordAuthorityCoherence.js';
import {
  accountSetStepUp, accountSetVerdict, designateVerdict, modelClassVerdict, modelStepUp, overlordAccounts, rebindMovedDetail, rebindVerdict, restartVerdict,
  renewalSetOf, retireVerdict, routeOf, type AccountFacts, type OldBodyState,
  type OverlordBodyState,
} from './overlordDesignation.js';
import {
  consentDoorVerdict, consentProposalOf, consentStartsWithOf, consentWireOf, parseConsentBody, retireConsentVerdict, type ConsentRead,
} from './overlordConsent.js';
import type { ConsentAnswer, StartNowConsent } from '../../../shared/overlord-consent.js';
import { ANCHOR_SLOT_LANE } from '../../../shared/lane-arm.js';
import {
  PENDING_DEADLINE_MS, createBody, drainOwedStops, laneViewOf, logUnreadLanes, readAccountFacts, restartBody, startFactsOf,
} from './overlordStartSteps.js';
import { startPassOf, type StartPassDeps } from './overlordStartPass.js';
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

/** A body call's answer. `lost` (wave 361) marks a route write whose ccd call did not run or whose answer was lost (cut short,
 *  or an ending that could not be measured), which a later call may find healed; a refusal without it is ccd's own answer or a
 *  call the deployed ccd cannot make. Only the route writes set it. */
export type BodyAnswer = { ok: true } | { ok: false; detail: string; lost?: true };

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
  // C86's lift on Retire when it wrote no consent row (auto-start PR 3, Task 7; `overlordAutoStartStore.ts#liftStopsInTx`).
  | 'liftStops'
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
    // Retire's own lift runs after a refused consent write too, before the designation read refuses: no lane row, nothing lifted.
    liftStops: () => ({ lifted: false, repaired: false }),
  },
  journal: { appendInTx: () => ({ ok: false, error: 'authority-unmeasured', detail: 'this server has no authority journal' }) },
};

// ── tables ────────────────────────────────────────────────────────────────────────────────────────────────────────────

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

// The drain and the account-facts read moved to `overlordStartSteps.ts` (auto-start PR 2, Task 2); `drainOwedStops` and
// `DrainResult` stay importable from here.
export { drainOwedStops, type DrainResult } from './overlordStartSteps.js';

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
  /** The start lane's shadow pass's own reach (auto-start PR 2, Task 9; `overlordStartPass.ts#StartPassDeps` less the serialiser
   *  and the clock, which are this port's). Absent: the port has no `startPass`. */
  readonly start?: Omit<StartPassDeps, 'serial' | 'clock'>;
  /** The doors' record of their own first prompts (`overlordStartSteps.ts#recordFirstPrompts`, wave 357 fix B), bound to the
   *  generation the door's start minted (fix round 1, F3). Absent: none. */
  readonly prompted?: (sessionId: string, genId: number) => boolean;
}

/** The watcher's port into the designation (designation B): the deadline sweep's facts and its three acts
 *  (`renewalActs.ts#OverlordLanePort`), the write-set step before each renewal of the Overlord (`beforeRenew`), and the start
 *  lane's shadow pass (`startPass`, auto-start PR 2) when `start` is wired. Every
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
    // Wave 361: every refusal names its step and whether it lasts (`renewalPreCall.ts#BeforeRenewAnswer`), and an account read
    // that throws is a passing refusal of its own rather than a throw, so the act can feed the try to the machine.
    beforeRenew: (id) => d.serial(async (): Promise<BeforeRenewAnswer> => {
      let facts: AccountFacts;
      try { facts = await readAccountFacts(d); } catch (e) {
        return { ok: false, step: 'facts', detail: e instanceof Error ? e.message : String(e), lasting: false };
      }
      const v = renewalSetOf(d.coord.designationRead(), id, facts);
      if (!v.ok) return { ok: false, step: 'designation', detail: v.detail, lasting: v.lasting };
      const set = await d.body.writeSet(id, { poolset: v.poolset, acctorder: v.acctorder });
      if (!set.ok) return { ok: false, step: 'set-write', detail: set.detail, lasting: writeRefusalLasts(set) };
      const cls = await d.body.writeClass(id, v.model);
      return cls.ok ? { ok: true } : { ok: false, step: 'class-write', detail: cls.detail, lasting: writeRefusalLasts(cls) };
    }),
    ...(d.start === undefined ? {} : { startPass: startPassOf({ ...d.start, serial: d.serial, clock: d.clock }) }),
    ...(d.prompted === undefined ? {} : { designationPrompted: d.prompted }),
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

  // GET: the row's view, the C56 list and the counted accounts under the row's set and class, and `unknown-pool` warnings.
  app.get('/api/overlord/designation', async (req, reply) => {
    if (!deps.gate(req, reply, { cap: null }).pass) return reply;
    const read = coord.designationRead();
    if (read.kind === 'unmeasured') return refuseRoute(reply, 'unavailable', { detail: UNREADABLE });
    const row = read.row;
    // The consent beside the designation, on both arms (auto-start PR 4, Task 3, D-9424). The account facts are read once, for the
    // counts and the proposal. A read that throws leaves the proposal null and the no-row answer standing (it never read the facts
    // before, so it never newly refuses); with a row it refuses `unavailable` as the counts always did, never an empty list
    // (C16's residual). A consent row that cannot be read is `unmeasured`, never a refusal.
    let f: Awaited<ReturnType<typeof accountFactsOf>> | null = null;
    let factsError: string | null = null;
    try { f = await accountFactsOf(); } catch (err) { factsError = err instanceof Error ? err.message : String(err); }
    const consentRead = ((): ConsentRead => {
      try { return coord.consentRead(); } catch (err) { return { word: 'unmeasured', detail: err instanceof Error ? err.message : String(err) }; }
    })();
    const proposal = consentProposalOf(f);
    const consent: ConsentAnswer = { read: consentWireOf(consentRead), proposal, startsWith: consentStartsWithOf(row, consentRead, proposal) };
    if (row === null) return { ok: true, designation: null, consent };
    if (f === null) return refuseRoute(reply, 'unavailable', { detail: factsError ?? 'the account facts could not be read' });
    const accounts = overlordAccounts(row.accountPools, row.model, f);
    const warnings = row.accountPools.pools.filter((p) => !poolRostered(f.roster, p)).map((pool) => ({ warning: 'unknown-pool' as const, pool }));
    return { ok: true, designation: row, accounts, warnings, consent };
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
      start = startFactsOf(deps);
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
    const made = await createBody(deps, { id, slug, verdict, model: parsed.model, dec });
    if (!made.ok) return refuseRoute(reply, 'fleetFailed', { detail: made.detail, sessionId: made.sessionId });
    // Start now records the start consent (D-9292, D-9429, review 5078 F10): only here, once the body is made, in the act that
    // answers. The `fleetFailed` arm above and every refusal before it record none. A body with no `lanes` records nothing.
    const consent = parsed.lanes === undefined ? undefined : startNowConsentOf(parsed, parsed.lanes, actor);
    const f = await accountFactsOf().catch(() => null);
    const warnings = f === null ? [] : parsed.accountPools.pools.filter((p) => !poolRostered(f.roster, p)).map((pool) => ({ warning: 'unknown-pool' as const, pool }));
    return { ok: true, state: 'pending', sessionId: id, deadlineAt, warnings, awake: true, prompted: made.prompted, ...(consent === undefined ? {} : { consent }) };
  }

  /** The consent Start now records, built by the consent door's own verdict over a read made here and written through the consent
   *  store's one writer, as `POST /api/overlord/auto-start` writes an `on` (no second builder of the record). A refused write
   *  leaves the start standing and says why: the writer's own word, or the journal's. Never throws. */
  function startNowConsentOf(parsed: DesignateBody, lanes: NonNullable<DesignateBody['lanes']>, actor: RecordedActor): StartNowConsent {
    try {
      const v = consentDoorVerdict({ state: 'on', model: parsed.model, accountPools: parsed.accountPools, lanes }, coord.consentRead(), opKeyOf('consent'));
      if (v.act === 'refuse') return { recorded: false, word: v.word, detail: v.detail };
      if (v.act !== 'write') return { recorded: false, word: 'internal', detail: 'the consent door asked for no write of an on' };
      const r = coord.setConsent(deps.journal, { write: v, actor, at: deps.clock.wall() });
      if (!r.ok) {
        const word = 'authority' in r ? AUTHORITY_REFUSAL[r.authority] : 'internal';
        const detail = 'authority' in r ? r.detail : 'the door handed the writer an actor the identity port did not mint';
        console.warn(`ccrc-server: Start now could not record the start consent: ${'authority' in r ? `${r.authority}: ${r.detail}` : r.reason}`);
        return { recorded: false, word, detail };
      }
      // A guard, not a path today: `changed: false` is the writer's answer to a row-only append with no consent row (review 4869
      // A1's arm), and an `on` record always widens, which the journal refuses rather than lands row-only, so an `on` never
      // reaches it. Kept so a future writer answer is said as "not recorded", never as recorded.
      if (!r.changed) return { recorded: false, word: 'journal-unreadable', detail: 'the authority journal could not record the consent' };
      return { recorded: true };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      console.warn(`ccrc-server: Start now could not record the start consent: ${detail}`);
      return { recorded: false, word: 'unavailable', detail };
    }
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
      start = startFactsOf(deps);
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
    const made = await createBody(deps, { id, slug, verdict, model, dec });
    if (!made.ok) return refuseRoute(reply, 'fleetFailed', { detail: made.detail, sessionId: made.sessionId });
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
      const anchor = laneViewOf(deps, ANCHOR_SLOT_LANE);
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
      // The steps after the verdict live in `overlordStartSteps.ts#restartBody` (auto-start PR 3, Task 2), which the start lane runs too.
      const id = binding!.sessionId;
      const done = await restartBody(deps, { id, endAttempt: v.endAttempt, now, by: actor.subject });
      if (!done.ok) return refuseRoute(reply, done.word, { detail: done.detail, ...('sessionId' in done ? { sessionId: done.sessionId } : {}) });
      return { ok: true, sessionId: id, awake: done.awake, prompted: done.prompted };
    });
  });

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
      // C86: Retire lifts the start lane's stops. An `off` it wrote lifted them in its own transaction; otherwise (the consent
      // already off, or the write refused or row-only with no row) the lift runs here, in a transaction of its own (D-9343).
      if (consent !== 'off') coord.liftStops(deps.clock.wall());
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
      // The writer wrote nothing: the journal answered row-only and no consent row stands (review 4831 F2). The consent still reads
      // unconfirmed, so the answer says that and that nothing was recorded, never the already-off arm's `off` (review 4869 A1).
      if (!r.changed) return { ok: true, changed: false, state: 'unconfirmed', recorded: false };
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
