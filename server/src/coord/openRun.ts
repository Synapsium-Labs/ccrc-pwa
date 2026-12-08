import { isPositiveDecimalSafeInteger, isRegistryId, shapeProgramSlug } from '../../../shared/api.js';
import type { RunKind, RunRefuseCode, RunSummary } from '../../../shared/api.js';
import { LINEAR_SYNC_PROGRAMME, type EpicState, type TicketState } from '../../../shared/plan.js';
import { epicAdmitsRun, epicForOpen, runMustNameTicket, ticketIsHeld } from './planPolicy.js';
import { epicParallelVerdict, modeActs } from './programmeLimits.js';
import type { LimitWould, LimitsMode } from '../../../shared/programme-limits.js';
import type { OpenRunTicket } from './planStore.js';
import { decideOtherLane, type OtherLaneReads } from './otherLanes.js';
import { programmeRequestVerdict, REQUEST_UNREAD_DETAIL, type RequestOwnerRead, type RequestRefusal } from './requestMail.js';

/**
 * `POST /api/runs`' synchronous preconditions, decided (D-5384, audit ticket
 * ARCH-21, GitHub #548 — the prerequisite of coordinator-first Task 11b). L1:
 * no `fs`, no fastify, no `reply`, no clock; its one value import is L0,
 * `shared/api.ts`. The route (`coord/routes.ts`, L4) gathers the facts, calls
 * `openRunPreconditions` inside `coordMutex`, and answers a refusal through the
 * route refusal helpers (`server/src/refuse.ts`) — it decides none of this.
 *
 * WHAT MOVED HERE, behaviour-identical: the body shape and `kind`, the review
 * arm (design 2026-09-14 §5.1, D-2799), the one programme-slug shaping, the one
 * home shaping (D-2349), F1's `project-mismatch` (design 2026-09-08 §3 F1),
 * F2's home verdict (§3 F2, D-2867) and §12's `claimant-is-a-worker` (spec
 * 2026-09-16, D-3012, D-3054). WHAT DID NOT: rule 3's child gate
 * (`childBind.ts`, an awaited registry read that must run after every DB-only
 * refusal here), the registry `project` stamp, `openRun` itself, and every act
 * after it — the route keeps those, in that order.
 *
 * THE ORDER IS THE CONTRACT. `OPEN_RUN_GATES` runs top to bottom and the first
 * refusal wins, so a body two gates refuse gets the earlier one's answer. The
 * order is pinned by `open-run-preconditions.test.ts`'s gate-order table: a row
 * per adjacent pair one body can trip together, each with a recorded reorder
 * mutant. A new gate (Task 11b's attribution, project-mismatch and
 * not-a-child) is a new entry here plus its rows there. Since D-5523 the
 * `claimantProject` gate measures and stamps the claimant's project but no
 * longer compares it: a coordinator may sit in any project.
 *
 * PURE OVER ITS FACTS. The store reads are passed in as synchronous lookups and
 * called LAZILY, by the gate that needs each one, so a refusal still costs only
 * the reads ahead of it — exactly the reads the inline handler made. A
 * malformed body reads nothing; a work open never reads a reviewed run.
 *
 * ASYNC SINCE TASK 11b (D-5387). Coordinator-first Task 11b's three gates read
 * the REGISTRY (the claimant's `.uuid` and `.project`, the named session's
 * child marker), and a registry read is awaited — on a two-box fleet it is an
 * agent round trip. So the decider is `async` and a gate may answer a promise:
 * the registry lookups stay lazy and in gate order exactly like the store's,
 * rather than being read up front for every body (a malformed one included).
 * Still L1: the lookups are passed in, and nothing here touches `fs`.
 */

/** The reviewed run, as far as the review arm reads it. */
export type ReviewedRunFacts = Pick<RunSummary, 'kind' | 'state' | 'program' | 'claimedBy' | 'project' | 'wave' | 'waveOf'>;

export interface OpenRunFacts {
  /** The request body, untrusted and unshaped. */
  readonly body: Readonly<Record<string, unknown>>;
  /** `HOME_PROJECT_LEGACY_ACCEPTED`, read once by the route and passed in, so
   *  the other branch stays drivable after the flip (D-2867). */
  readonly legacyAccepted: boolean;
  /** `CoordStore.run(id)`: two answers on success (a row, or none) and a third
   *  for an unreadable store — never folded into "no run". */
  readonly reviewed: (id: number) => { ok: true; run: ReviewedRunFacts | null } | { ok: false; detail: string };
  /** `CoordStore.sessionProject`: the project this store's history binds a
   *  session to, or null when it binds it to none (absence permits). */
  readonly sessionProject: (sessionId: string) => string | null;
  /** Whether this box has a programme row for the slug — measured apart from
   *  `programHome`, whose null answers both "no row" and "row, NULL home". */
  readonly programKnown: (slug: string) => boolean;
  readonly programHome: (slug: string) => string | null;
  /** `claimantsOfSession` (coord/bindingReads.ts): every coordinator this session is currently
   *  the worker of, newest first. */
  readonly openClaimantsOf: (sessionId: string) => readonly string[];
  /** D-5298: whether the fleet box's `ccrc-api` attributes `runs open`
   *  (`fleetCarriesRunsAttribution`, computed by the route). False: an open
   *  without `claimedByUuid` is accepted and journaled `unattributed`. */
  readonly fleetCarriesAttribution: boolean;
  /** D-5298: the claim lanes' attribution check (`requireAttribution`'s
   *  verdict, `coord/routes.ts`) for `claimedBy` against `claimedByUuid`. */
  readonly attribute: (claimant: string, uuid: string) => Promise<AttributionRead>;
  /** D-5298: an UNATTRIBUTED claimant (before the switch-over) is a listed
   *  registry row — `<claimant>.uuid` in the registry listing — or
   *  `unknown-sender`, so no later gate path-joins an unlisted id (`../x`)
   *  into a field read. */
  readonly claimantListed: (claimant: string) => Promise<AttributionRead>;
  /** D-5298: the claimant's OWN registry project, MEASURED (`fieldMeasured`,
   *  never `SessionRecord.project`'s `project ?? id` default). */
  readonly claimantProject: (claimant: string) => Promise<ClaimantProjectRead>;
  /** D-5298: what the registry says the named `sessionId` is. */
  readonly sessionMark: (sessionId: string) => Promise<SessionMarkRead>;
  /** D-8181: the programme's plan facts, read lazily by `planGate` only. `required` is the row's `planRequired`, and
   *  true for a slug with no row (a new programme that skipped `plan put`); `ended` is `planEnd IS NOT NULL`; `ticket`
   *  finds a ticket of this programme by key (an Upkeep ticket belongs to no programme, so it is never found). */
  readonly plan: (slug: string) => OpenRunPlanFacts;
  /** Overlord W1 other lanes (C48): the designation and the claimant's launch profile, read by `overlordClaimant`. */
  readonly otherLaneReads: OtherLaneReads;
  /** Overlord W2, request ids A: the request record's row as the owner rule reads it (`requestOwnerReadOf` over
   *  `requestById`), read only by the `request` gate; `unmeasured` when the read threw. */
  readonly requestOwner: (requestId: number) => RequestOwnerRead | 'unmeasured';
  /** Overlord W2, request ids A (review 4216 F2): whether the store's own ownership rungs (`openRunOwnershipOf`, the rule
   *  `CoordStore.openRun` applies inside its transaction) admit this claimant to the programme; `unmeasured` when the read
   *  threw. Read only by the `request` gate, and only for an open that names a request. */
  readonly openOwnership: (program: string, claimedBy: string, uuid: string | null) => 'admits' | 'refuses' | 'unmeasured';
}

export interface OpenRunPlanFacts {
  required: boolean; ended: boolean;
  /** Programme work map WM1: the plan declares at least one phase; `tickets` lists one epic's tickets, as stored. */
  phased: boolean; tickets(epicId: number): readonly { key: string; state: TicketState; runId: number | null }[];
  epics: readonly { id: number; key: string; waves: readonly number[]; state: EpicState }[];
  ticket(key: string): { id: number; epicId: number; project: string; state: TicketState; runId: number | null } | null;
  /** Programme limits (spec 2026-12-07 §2.4): the epics with a work run in flight, by id; the programme's `parallelEpics`;
   *  and the limits mode. */
  inFlight(): readonly number[];
  parallelLimit: number;
  limitsMode: LimitsMode;
}

/** The attribution refusals, each a `RouteRefusal` word the claim lanes
 *  already send (`unknown-sender` and `stale-uuid` 403, `registry-unmeasurable`
 *  502). */
export type AttributionRefusal = 'registry-unmeasurable' | 'unknown-sender' | 'stale-uuid';
export type AttributionRead = { ok: true } | { ok: false; error: AttributionRefusal; detail: string };

/** Three answers, never folded: a measured non-empty project; NONE (the field
 *  is absent or empty — a fact about the row); and UNREADABLE (transient, not a
 *  fact). */
export type ClaimantProjectRead =
  | { kind: 'measured'; project: string } | { kind: 'none' } | { kind: 'unreadable' };

/** What the registry says a `sessionId` is (D-5298), in spec §4's words:
 *   - `absent`: no `.uuid` listed — not a registry row yet. ADMITTED: a
 *     dispatch opens its run before `ws-add --child <run>` makes the row;
 *   - `child`: a row whose `ChildMark` is `{kind: 'child'}`;
 *   - `root`: a row whose `ChildMark` is `{kind: 'none'}` — a session that is
 *     not a dispatched child, which is every session the operator creates;
 *   - `unbuilt`: a `.uuid` listed but no row could be built around it and no
 *     `.child` listed — it cannot be proven absent, so it is refused as
 *     unmeasurable rather than admitted;
 *   - `deferred`: the registry could not be listed, or the marker is listed
 *     but unreadable, or listed with no row built around it. Rule 3's child
 *     gate (`childBind.ts`), which runs next and re-reads, refuses every one
 *     of these `spent-unmeasured`, so this gate does not answer them twice. */
export type SessionMarkRead =
  | { kind: 'absent' } | { kind: 'child' } | { kind: 'root' } | { kind: 'unbuilt' } | { kind: 'deferred' };

/** The detail an `attribution-required` refusal carries: the remedy, verbatim
 *  from spec §6.4. */
export const ATTRIBUTION_REQUIRED_DETAIL = "upgrade the fleet box's ccrc-api (ccrc rollout)";

/** What the open route must DO about the body's `homeProject` and the
 *  programme's stored one. SIX answers, none folded into another: `write` and
 *  `agrees` both mean "nothing extra to do" but for different reasons and at
 *  different moments (a first insert versus a later open), and collapsing them
 *  would make the backfill event impossible to place correctly. */
export type HomeProjectVerdict =
  | { kind: 'write' }
  | { kind: 'agrees' }
  | { kind: 'backfill'; home: string }
  | { kind: 'legacy' }
  | { kind: 'required' }
  | { kind: 'mismatch'; by: string };

/**
 * The home decision, pure and independently testable — no store, no reply, no
 * clock. MOVED HERE from `coord/routes.ts` by D-5384, which ends the ring
 * compromise its old docstring recorded (an L1 decision defined in L4 so the
 * legacy flip stayed a one-constant change): the flip is done (D-2867), the
 * constant `HOME_PROJECT_LEGACY_ACCEPTED` stays in `coord/routes.ts`, and
 * `coord/routes.ts` re-exports this function so its importers are unchanged.
 *
 * `known` and `stored` are TWO INPUTS and not one, because `programHome`
 * answers `null` both for a programme row with a NULL home and for a slug with
 * no row, and this function's caller acts on those differently: the first is a
 * BACKFILL that records an event, the second is a first insert that records
 * nothing. Establishing existence is the caller's job, and passing the answer
 * in is what keeps that overloaded null out of the decision.
 *
 * An ABSENT body home is decided by `legacyAccepted` alone — never by `known`
 * or `stored` — because the column stays NULL either way: nothing is guessed
 * into it, so a later explicit home can backfill it instead of colliding.
 */
export function homeProjectVerdict(input: {
  body: string | undefined; known: boolean; stored: string | null; legacyAccepted: boolean;
}): HomeProjectVerdict {
  if (input.body === undefined) {
    return input.legacyAccepted ? { kind: 'legacy' } : { kind: 'required' };
  }
  if (!input.known) return { kind: 'write' };
  if (input.stored === null) return { kind: 'backfill', home: input.body };
  return input.stored === input.body ? { kind: 'agrees' } : { kind: 'mismatch', by: input.stored };
}

/** What `POST /api/runs` accepts as a `homeProject`, decided ONCE at the door
 *  (PR #75 review round 1, F2 + F4). Two answers, never folded: an accepted
 *  value is TRIMMED — the same fold `fieldMeasured` applies to a registry
 *  field — and a refused one carries the sentence the caller is told. */
export type HomeProjectShape = { ok: true; home: string } | { ok: false; detail: string };

/**
 * A home is a single path segment under `projectsRoot`, and nothing else
 * (D-2349):
 * `ledgerAbsPath` joins it there, and the first non-NULL home a programme
 * stores is permanent (`setProgramHome` is `WHERE homeProject IS NULL`), so
 * a whitespace-wrapped spelling would home the programme at `'demo\n'` for
 * ever — every later open sending the clean spelling refused `home-mismatch`
 * against a value that RENDERS the same — and a `..` segment would name a
 * file outside the projects root. Pure, so `home-project.test.ts` drives
 * every branch; the route reads `detail` onto its 400 verbatim.
 */
export function shapeHomeProject(raw: string): HomeProjectShape {
  const home = raw.trim();
  if (home === '') return { ok: false, detail: 'homeProject is empty' };
  if (home === '.' || home === '..' || home.includes('/')) {
    return { ok: false, detail: `homeProject must be a single path segment, not ${JSON.stringify(home)}` };
  }
  return { ok: true, home };
}

/** The run refusals this decider answers in `refused` (a `RunRefuseCode`
 *  body key, with `by`), as opposed to the `error` words. */
export type OpenRunConflictCode = Extract<RunRefuseCode,
  'project-mismatch' | 'home-mismatch' | 'claimant-is-a-worker' | 'attribution-required' | 'not-a-child'
  | 'reserved-programme' | 'plan-closed' | 'plan-missing' | 'wave-epic-mismatch' | 'ticket-unavailable' | 'ticket-required'
  // Programme limits (spec 2026-12-07 §2.4): a work run in a new epic past the programme's parallel-epics limit, mode `on`.
  | 'epic-parallel-limit'>;

/** One refusal, carrying the gate that answered it (for the order table; the
 *  route does not send it) and exactly the body fields the inline sends wrote:
 *  the bare shape refusal has NO `detail` key, every other `error` has one. */
export type OpenRunRefusal =
  | { gate: OpenRunGate; error: 'bad-request'; detail?: string }
  | { gate: OpenRunGate; error: 'run-unreadable' | 'bad-session-id' | AttributionRefusal | OverlordClaimantRefusal | RequestRefusal; detail: string }
  | { gate: OpenRunGate; refused: OpenRunConflictCode; by?: string; detail?: string };

/** The admitted open, shaped: what `CoordStore.openRun` and the route's later
 *  acts read, never the raw body. A review run's project, wave and waveOf are
 *  the REVIEWED run's (D-2799). */
export interface OpenRunPlan {
  program: string; title: string; project: string; wave: number; waveOf: number | null;
  claimedBy: string; kind: Exclude<RunKind, 'unknown'>; reviews: number | null;
  homeProject?: string; sessionId?: string;
  /** D-8071: the name a NEW programme row takes; absent, the slug as words. */
  programmeTitle?: string;
  /** D-5298: accepted with no `claimedByUuid` before the switch-over. */
  unattributed: boolean;
  /** The attributed claimant's uuid (D-5298), or null for an unattributed open: the incarnation the programme's binding
   *  names and compares (programme lifecycle D-8985, D-8993). */
  claimedByUuid: string | null;
  /** The claimant's measured registry project — the `claimantProject` gate's
   *  read, handed to `openRun`'s `coordProject` stamp so it is read once. */
  coordProject: string;
  /** D-8181: the ticket the run attaches to in the same transaction that inserts it; null for a review run and for a
   *  programme that declares no plan and does not require one. */
  ticket: OpenRunTicket | null;
  /** Overlord W2, request ids A: the request this run is made for, which its programme owns (the `request` gate); null names
   *  none, as an older client's open does. */
  requestId: number | null;
}

/** A limit the open would break, read while the mode is `shadow` (or `on`, for a refusal): the route records it after the
 *  open commits, stamped with its own clock. */
export type OpenRunWould = Omit<LimitWould, 'at'>;

export type OpenRunVerdict =
  | { ok: true; home: HomeProjectVerdict; open: OpenRunPlan; would?: readonly OpenRunWould[] }
  | { ok: false; refusal: OpenRunRefusal; would?: readonly OpenRunWould[] };

/** The decider's working state: the facts, plus what earlier gates shaped. */
interface Ctx {
  readonly f: OpenRunFacts;
  readonly b: Readonly<Record<string, unknown>>;
  slug?: string;
  target?: ReviewedRunFacts;
  home?: string;
  verdict?: HomeProjectVerdict;
  unattributed?: boolean;
  coordProject?: string;
  mark?: SessionMarkRead;
  ticket?: OpenRunTicket | null;
  would: OpenRunWould[];
}

/** C48's two words at `overlordClaimant`, `error` words sent by `refuseRoute` (slug `overlord-run-refusal-is-an-error-word`). */
type OverlordClaimantRefusal = 'overlord-not-a-coordinator' | 'unmeasured';
type GateResult = { error: 'bad-request'; detail?: string }
  | { error: 'run-unreadable' | 'bad-session-id' | AttributionRefusal | OverlordClaimantRefusal | RequestRefusal; detail: string }
  | { refused: OpenRunConflictCode; by?: string; detail?: string } | undefined;
type Gate = (c: Ctx) => GateResult | Promise<GateResult>;

const isReview = (c: Ctx): boolean => c.b.kind === 'review';
const bad = (detail: string): GateResult => ({ error: 'bad-request', detail });

/**
 * THE GATES, IN ORDER (D-5384). One entry per refusal condition, each on its
 * own line so a reorder is a one-line swap; the review gates answer nothing on
 * a work run. Comments name the inline handler's reasons for each position.
 */
const GATES = [
  // Design 2026-09-14 §5.1 / D-2799. `kind` absent is 'work'. BEFORE the shape
  // guard: that guard's own project/wave relaxation reads `kind !== 'review'`
  // and would otherwise fold an invalid `kind` into the bare `bad-request`.
  ['kind', (c) => (c.b.kind === undefined || c.b.kind === 'work' || c.b.kind === 'review') ? undefined : bad('kind must be work or review')],
  // The body shape. Present-and-not-a-string `homeProject` is malformed; its
  // VALUE is shaped once, at `home-shape` (D-2349; PR #75 review round 1, F2 + F4).
  ['shape', (c) => {
    const { program, title, claimedBy, sessionId, homeProject } = c.b, b = c.b, kind = b.kind;
    return (typeof program !== 'string' ||
      typeof title !== 'string' || title.trim() === '' ||
      (kind !== 'review' && (typeof b.project !== 'string' || b.project.trim() === '')) ||
      (b.project !== undefined && typeof b.project !== 'string') ||
      typeof claimedBy !== 'string' || claimedBy.trim() === '' ||
      (kind !== 'review' && !isPositiveDecimalSafeInteger(b.wave)) ||
      (b.wave !== undefined && !isPositiveDecimalSafeInteger(b.wave)) ||
      !(b.waveOf === undefined || b.waveOf === null || isPositiveDecimalSafeInteger(b.waveOf)) ||
      !(sessionId === undefined || (typeof sessionId === 'string' && sessionId.trim() !== '')) ||
      // D-5298: a sent `claimedByUuid` is a non-empty string; absent is the
      // unattributed open the `attribution` gate decides.
      !(b.claimedByUuid === undefined || (typeof b.claimedByUuid === 'string' && b.claimedByUuid.trim() !== '')) ||
      !(homeProject === undefined || typeof homeProject === 'string') ||
      // D-8071: an optional programme name, a non-blank string when sent.
      !(b.programmeTitle === undefined || (typeof b.programmeTitle === 'string' && b.programmeTitle.trim() !== '')) ||
      // Overlord W2, request ids A: an optional request id, a positive safe integer when sent; absent or null names none.
      !(b.requestId === undefined || b.requestId === null || isPositiveDecimalSafeInteger(b.requestId)))
      ? { error: 'bad-request' } : undefined;
  }],
  // D-8181 (design 2026-11-10 §4.4): the reserved `linear-sync` slug is never a run's programme. Body-only, so it asks
  // nothing of the store; the slug is shaped here the way `program` shapes it below (a bad slug is that gate's refusal).
  ['reservedProgramme', (c) => {
    const s = shapeProgramSlug(c.b.program as string);
    return s.ok && s.slug === LINEAR_SYNC_PROGRAMME ? { refused: 'reserved-programme' } : undefined;
  }],
  // D-8181: an optional `ticket` is the key of a ticket of the programme's plan: a non-blank string when sent.
  ['ticketShape', (c) => (c.b.ticket === undefined || (typeof c.b.ticket === 'string' && c.b.ticket.trim() !== ''))
    ? undefined : bad('ticket must be the key of a ticket of the programme')],
  // Path identity (spec §2.3). Every id this route stores can later reach an
  // id-taking argv: `wsHold`, then dispatch, close and the routing door. So
  // each is asked the ONE predicate here, AS GIVEN: `openRun` stores the
  // untrimmed body field, so a padded id is refused rather than stored. Right
  // after the shape guard, so each names its field; ahead of the review arm,
  // so a review open with a bad `sessionId` answers `bad-session-id` before
  // `reviewSession` refuses any `sessionId`; and ahead of `attribution`,
  // so no registry listing or field read is ever made for such an id. The
  // project check is a work run's only: a review run's project is the
  // reviewed run's, read at `reviewProject`. A new WORK row can then never
  // carry a project ccd could read as a flag to `ws-add`. A new review row
  // copies the reviewed run's STORED project, which this check does not read
  // (carried as `work-run-project-reaches-ws-add-unchecked`).
  ['claimedById', (c) => isRegistryId(c.b.claimedBy) ? undefined : { error: 'bad-session-id', detail: 'claimedBy is not a registry id' }],
  ['sessionIdId', (c) => (c.b.sessionId === undefined || isRegistryId(c.b.sessionId)) ? undefined : { error: 'bad-session-id', detail: 'sessionId is not a registry id' }],
  ['projectFlag', (c) => (!isReview(c) && /^[-.]/.test(c.b.project as string)) ? bad('project must not begin with - or .') : undefined],
  ['reviewsOnWork', (c) => (!isReview(c) && c.b.reviews !== undefined) ? bad('reviews is only accepted with kind review') : undefined],
  ['reviewsId', (c) => (isReview(c) && !isPositiveDecimalSafeInteger(c.b.reviews)) ? bad('reviews must name the work run under review (a positive run id)') : undefined],
  // ABOVE the review arm (Task 5 review I2): the reviewed run's `program` is
  // already shaped, so a raw comparison let a padded slug pass a work open and
  // fail the identical review open.
  ['program', (c) => {
    const s = shapeProgramSlug(c.b.program as string);
    if (!s.ok) return bad(s.detail);
    c.slug = s.slug;
    return undefined;
  }],
  ['reviewSession', (c) => (isReview(c) && c.b.sessionId !== undefined) ? bad('sessionId is refused on a review run — it always spawns fresh on its own workspace') : undefined],
  // D-5298 (coordinator-first Task 11b, spec §6.4): the claimant PROVES it is
  // the claimant. AFTER every body-only gate (each is cheaper, and reveals
  // nothing about the store) and BEFORE the first store read (`reviewRead`),
  // so a caller that is not the claimant it names learns nothing about the
  // store: not whether a reviewed run exists, not the project a session is
  // bound to, not a programme's home, not whose worker the claimant is.
  // Freshness, not identity (`requireAttribution`'s own note). Before the
  // switch-over an absent uuid is ACCEPTED and journaled; a SENT one is always
  // checked, so a stale claimant is refused in either state.
  ['attribution', async (c) => {
    const uuid = c.b.claimedByUuid;
    if (uuid === undefined) {
      if (c.f.fleetCarriesAttribution) return { refused: 'attribution-required', detail: ATTRIBUTION_REQUIRED_DETAIL };
      const listed = await c.f.claimantListed(c.b.claimedBy as string);
      if (!listed.ok) return { error: listed.error, detail: listed.detail };
      c.unattributed = true;
      return undefined;
    }
    const r = await c.f.attribute(c.b.claimedBy as string, uuid as string);
    return r.ok ? undefined : { error: r.error, detail: r.detail };
  }],
  // Overlord W1 other lanes (C48, §3.5): the Overlord's body never becomes a claimant. After `attribution` (an
  // unattributed or stale caller keeps its answer) and before `reviewRead`, the first store read, so a refused open
  // leaves no `planned` row, places no hold and learns nothing about the store.
  ['overlordClaimant', async (c) => {
    const v = await decideOtherLane('runOpen', c.b.claimedBy as string, c.f.otherLaneReads);
    return v.kind === 'refuse' ? { error: v.word, detail: v.detail } : undefined;
  }],
  ['reviewRead', (c) => {
    if (!isReview(c)) return undefined;
    const r = c.f.reviewed(c.b.reviews as number);
    if (!r.ok) return { error: 'run-unreadable', detail: r.detail };
    if (r.run === null) return bad('reviews names no run');
    c.target = r.run;
    return undefined;
  }],
  ['reviewKind', (c) => (isReview(c) && c.target!.kind !== 'work') ? bad(`reviews must name a work run, not one of kind ${c.target!.kind}`) : undefined],
  ['reviewState', (c) => (isReview(c) && c.target!.state !== 'awaiting-review') ? bad(`reviews must name a run at awaiting-review, not ${c.target!.state}`) : undefined],
  ['reviewProgram', (c) => (isReview(c) && c.target!.program !== c.slug) ? bad(`program must be the reviewed run's (${c.target!.program})`) : undefined],
  ['reviewClaimant', (c) => (isReview(c) && c.target!.claimedBy !== c.b.claimedBy) ? bad('claimedBy must be the reviewed run\'s coordinator') : undefined],
  ['reviewProject', (c) => (isReview(c) && c.b.project !== undefined && c.b.project !== c.target!.project) ? bad(`project must be the reviewed run's (${c.target!.project})`) : undefined],
  ['reviewWave', (c) => (isReview(c) && c.b.wave !== undefined && c.b.wave !== c.target!.wave) ? bad(`wave must be the reviewed run's (${c.target!.wave})`) : undefined],
  ['reviewWaveOf', (c) => (isReview(c) && c.b.waveOf !== undefined && c.b.waveOf !== null && c.b.waveOf !== c.target!.waveOf) ? bad(`waveOf must be the reviewed run's (${c.target!.waveOf})`) : undefined],
  // THE ONE HOME SHAPING: every consumer after it reads `home`, never the raw field.
  ['homeShape', (c) => {
    if (typeof c.b.homeProject !== 'string') return undefined;
    const s = shapeHomeProject(c.b.homeProject);
    if (!s.ok) return bad(s.detail);
    c.home = s.home;
    return undefined;
  }],
  // F1: a session's workspace is a worktree in ONE repository. Before the row
  // exists, so a refusal leaves no `planned` orphan; a null answer permits.
  ['projectMismatch', (c) => {
    if (typeof c.b.sessionId !== 'string') return undefined;
    const bound = c.f.sessionProject(c.b.sessionId);
    const project = c.target !== undefined ? c.target.project : c.b.project as string;
    return bound !== null && bound !== project ? { refused: 'project-mismatch', by: bound } : undefined;
  }],
  // F2: the programme's home. `required` keeps its OWN sentence (D-2349): "your
  // JSON is malformed" and "this build requires a home" have different remedies.
  ['homeVerdict', (c) => {
    const known = c.f.programKnown(c.slug!);
    const v = homeProjectVerdict({
      body: c.home, known, stored: known ? c.f.programHome(c.slug!) : null, legacyAccepted: c.f.legacyAccepted,
    });
    c.verdict = v;
    if (v.kind === 'mismatch') return { refused: 'home-mismatch', by: v.by };
    if (v.kind === 'required') return bad('homeProject is required');
    return undefined;
  }],
  // D-8181 (design 2026-11-10 §4.4): what the programme's plan says about this open. A work run only: a review run attaches
  // nothing. After the home verdict (a programme with no row is read as one that requires a plan, so it is the home and the
  // plan's own refusals that name a new programme's missing pieces), and before the registry reads. The refusals run in
  // the order the design lists them: a closed plan, then no plan, then the wave's epic, then the ticket.
  ['planGate', (c) => {
    if (isReview(c)) { c.ticket = null; return undefined; }
    const slug = c.slug!, wave = c.b.wave as number, project = c.b.project as string;
    const p = c.f.plan(slug);
    if (p.ended) return { refused: 'plan-closed' };
    const live = p.epics.filter((e) => epicAdmitsRun(e.state));
    if (live.length === 0) {
      if (p.required) return { refused: 'plan-missing' };
      // A named ticket matches nothing in a programme with no live epic: say so rather than open without it.
      if (typeof c.b.ticket === 'string') return { refused: 'ticket-unavailable' };
      c.ticket = null;
      return undefined;
    }
    // Programme work map WM6 (D-8780): a named ticket's epic that lists no waves takes the run at any wave; else the wave's epic.
    const named = typeof c.b.ticket === 'string' ? p.ticket(c.b.ticket) : null;
    const ruled = epicForOpen(p.epics, wave, named === null ? null : named.epicId, typeof c.b.ticket === 'string');
    if ('refused' in ruled) return { refused: ruled.refused };
    const epicId = ruled.epicId;
    // Programme limits (spec 2026-12-07 §2.4): at most `parallelEpics` epics with a work run in flight. A run in an epic
    // already in flight always opens. `on` refuses; `shadow` opens and the route records the would-refusal; `off` decides nothing.
    const acts = modeActs(p.limitsMode);
    if (acts.record) {
      const inFlight = p.inFlight();
      const v = epicParallelVerdict({ epicId, inFlight, limit: p.parallelLimit });
      if (!v.ok) {
        const keyOf = (id: number) => p.epics.find((e) => e.id === id)?.key ?? `#${id}`;
        c.would.push({ program: slug, door: 'work-open', code: 'epic-parallel-limit', subject: keyOf(epicId) });
        if (acts.refuse) {
          return { refused: 'epic-parallel-limit', detail: `epics in flight: ${v.inFlight.map(keyOf).join(', ')} (limit ${p.parallelLimit}); `
            + 'finish or close one first, or open this run in one of them' };
        }
      }
    }
    if (typeof c.b.ticket !== 'string') {
      // Programme work map WM1 (D-8727, spec §4.1 D10): a phased plan's run names its open declared ticket, after the wave's epic.
      if (runMustNameTicket(p.phased, p.tickets(epicId))) return { refused: 'ticket-required' };
      c.ticket = { kind: 'new', epicId, project, title: c.b.title as string };
      return undefined;
    }
    const t = named;
    if (t === null || t.state === 'done' || t.state === 'dropped' || ticketIsHeld(t)) {
      return { refused: 'ticket-unavailable' };
    }
    if (t.epicId !== epicId) return { refused: 'wave-epic-mismatch' };
    c.ticket = { kind: 'existing', id: t.id, epicId, reproject: t.project === project ? null : project };
    return undefined;
  }],
  // §12: a dispatched worker may not coordinate. EVERY open claimant is read
  // (D-3054); a self-claimed run and an ownerless one are admitted (D-3012);
  // `by` names the newest offender.
  ['claimantWorker', (c) => {
    const workerOf = c.f.openClaimantsOf(c.b.claimedBy as string).find((x) => x !== c.b.claimedBy);
    return workerOf !== undefined ? { refused: 'claimant-is-a-worker', by: workerOf } : undefined;
  }],
  // Overlord W2, request ids A (H22, RI4): a run that names a request opens only for the programme that owns it. After
  // `program`, `attribution` and `claimantWorker` (fix round 1, F11), and before the registry reads, a DB read being the
  // cheaper one. The request is read ONLY for a claimant the store's own ownership rungs admit (review 4216 F2): a claimant
  // that does not own the programme reads no request here and gets exactly main's answer from the store's transaction for
  // any well-formed request id it sends, so it learns nothing about any request (a malformed id is refused for its shape by
  // the `shape` gate, before ownership, for anyone; only the shape is read). An unattributed caller and a worker are stopped
  // before this gate. For an admitted claimant, an unknown, unowned or foreign request is one word with one detail (F12,
  // H23); a record or an ownership read that could not be made is the store's `run-unreadable`. The request's state is not
  // read: a run made for a request that has just closed is harmless. The request is checked twice on purpose (review 4246
  // F1): here when ownership admits here, and always inside `CoordStore#openRun`'s transaction once ownership admits there,
  // because the route awaits between the two asks and an operator's resume or end can change the fact. A second check
  // against a changed fact, with the same reader and rule, not a second definition.
  ['request', (c) => {
    if (c.b.requestId === undefined || c.b.requestId === null) return undefined;
    const own = c.f.openOwnership(c.slug!, c.b.claimedBy as string, typeof c.b.claimedByUuid === 'string' ? c.b.claimedByUuid : null);
    if (own === 'refuses') return undefined;
    if (own === 'unmeasured') return { error: 'run-unreadable', detail: 'the programme record could not be read' };
    const id = c.b.requestId as number;
    const read = c.f.requestOwner(id);
    if (read === 'unmeasured') return { error: 'run-unreadable', detail: REQUEST_UNREAD_DETAIL };
    const v = programmeRequestVerdict(read, id, c.slug!);
    return v.ok ? undefined : { error: v.refuse, detail: v.detail };
  }],
  // D-5298 (spec §4, §6.4), D-5388, D-5523: the claimant's OWN registry
  // project, MEASURED and stamped (`coordProject`) — never compared. Since the
  // operator's ruling of 2026-10-18 (#601) a coordinator may sit in ANY project
  // and run a programme whose home and runs are elsewhere, which supersedes
  // D-5388's "the run's project or the programme's home". What stays project-
  // checked is the BINDING: F1 above, and `crossingSession` below, which reads
  // this stamp so a claimant outside the run's project binds only a fresh
  // spawn. On every open, a `sessionId` or not. FAILS CLOSED, because both the
  // stamp and `crossingSession` need a measurement: a row that records no
  // project is refused (`by` absent, the sentence says why), an unreadable
  // field is the transient 502. After the DB-only gates — a registry read is
  // the dearer one — and before `notAChild`.
  ['claimantProject', async (c) => {
    const r = await c.f.claimantProject(c.b.claimedBy as string);
    if (r.kind === 'unreadable') {
      return { error: 'registry-unmeasurable',
        detail: "the claimant's registry project could not be read — transient, not a fact about the claimant" };
    }
    if (r.kind === 'none') {
      return { refused: 'project-mismatch', detail: "the claimant's registry row records no project, so its project cannot be stamped" };
    }
    c.coordProject = r.project;
    return undefined;
  }],
  // D-5298 (spec §4): a session the operator created cannot become a child. A
  // `sessionId` naming an existing registry row whose `ChildMark` is not
  // `{kind: 'child'}` is refused; a row-less id is admitted (a dispatch opens
  // its run before `ws-add --child <run>` makes the row, and the marker it then
  // writes names this run). LAST, beside rule 3's child gate, which reads the
  // same row and runs next.
  ['notAChild', async (c) => {
    if (typeof c.b.sessionId !== 'string') return undefined;
    const m = await c.f.sessionMark(c.b.sessionId);
    c.mark = m;
    if (m.kind === 'root') {
      return { refused: 'not-a-child',
        detail: `${c.b.sessionId} is a registry row with no child marker — a session the operator created is never bound as a child` };
    }
    if (m.kind === 'unbuilt') {
      return { error: 'registry-unmeasurable',
        detail: `registry row for ${c.b.sessionId} is listed but unreadable — transient, not a fact about the session` };
    }
    return undefined;
  }],
  // D-5388, D-5523: a crossing (the claimant is not of the run's project —
  // of the home, or of any project since D-5523) binds only a FRESH spawn. An
  // existing child row of the run's project would otherwise be rebound to a
  // parent outside its project — a child of any other programme a confused
  // session claims. A row-less id (the
  // dispatch before `ws-add`) is admitted, like `notAChild`'s; `deferred` is
  // left to rule 3's child gate. Reads `notAChild`'s mark, never a second one.
  // Its `c.target` arm is defensive: `reviewSession` already refuses every
  // review that names a `sessionId`, so today only a work run reaches here.
  ['crossingSession', (c) => {
    if (typeof c.b.sessionId !== 'string' || c.mark?.kind !== 'child') return undefined;
    const project = c.target !== undefined ? c.target.project : c.b.project as string;
    return c.coordProject !== project
      ? { refused: 'project-mismatch', by: c.coordProject,
          detail: `${c.b.sessionId} is an existing session of ${project} and the claimant is of ${c.coordProject} — a crossing wave opens without sessionId and spawns fresh` }
      : undefined;
  }],
] as const satisfies readonly (readonly [string, Gate])[];

export type OpenRunGate = (typeof GATES)[number][0];
/** The gates in the order they run. Read by the order table's coverage check. */
export const OPEN_RUN_GATES: readonly (readonly [OpenRunGate, Gate])[] = GATES;

/**
 * Decide an open (D-5384): the first gate that refuses answers, else the
 * shaped plan and the home verdict the route acts on after `openRun`.
 */
/** Present only when a limit was broken, so a verdict with nothing to record keeps its shape. */
const wouldOf = (c: Ctx): { would?: readonly OpenRunWould[] } => (c.would.length > 0 ? { would: c.would } : {});

export async function openRunPreconditions(f: OpenRunFacts): Promise<OpenRunVerdict> {
  const c: Ctx = { f, b: f.body, would: [] };
  for (const [gate, run] of OPEN_RUN_GATES) {
    const r = await run(c);
    if (r !== undefined) return { ok: false, refusal: { gate, ...r } as OpenRunRefusal, ...wouldOf(c) };
  }
  const b = c.b, t = c.target, review = isReview(c);
  return {
    ok: true, home: c.verdict!,
    open: {
      program: c.slug!, title: b.title as string,
      project: t !== undefined ? t.project : b.project as string,
      wave: t !== undefined ? t.wave : b.wave as number,
      waveOf: ((t !== undefined ? t.waveOf : b.waveOf) ?? null) as number | null,
      claimedBy: b.claimedBy as string,
      kind: review ? 'review' : 'work', reviews: review ? b.reviews as number : null,
      ...(c.home !== undefined ? { homeProject: c.home } : {}),
      ...(typeof b.sessionId === 'string' ? { sessionId: b.sessionId } : {}),
      ...(typeof b.programmeTitle === 'string' ? { programmeTitle: b.programmeTitle } : {}),
      unattributed: c.unattributed === true, coordProject: c.coordProject!,
      claimedByUuid: typeof b.claimedByUuid === 'string' ? b.claimedByUuid : null,
      ticket: c.ticket ?? null,
      requestId: typeof b.requestId === 'number' ? b.requestId : null,
    },
    ...wouldOf(c),
  };
}
