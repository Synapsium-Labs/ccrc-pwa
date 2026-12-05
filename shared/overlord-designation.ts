// The Overlord's designation (Overlord spec §3.1, §3.2 C2, §3.4 C45, C46, C56; plan
// `docs/superpowers/plans/2026-11-14-overlord-w1/w1-designation.md` Tasks 1, 2, 5, 8 and 9): L0, one concern (the index's
// large-file question 1, slug `wire-types-in-sibling-modules`). The view of the one row, the model class words, the
// attempt outcomes, the capability words Start the Overlord requires, the set-side placement answer, the deadline sweep's
// fact and action (designation B) and the doors' body parsers (designate, rebind, and the two Settings doors). The account set is `poolset.ts#PoolSet`, reused. It imports types and one L0 shape check
// (`isSessionIdShape`, for rebind's pair), and nothing from `node:*`, because the PWA bundles this file.
import { isSessionIdShape } from './api.js';
import type { PoolSet } from './poolset.js';
import type { ActorWire } from './overlord-identity.js';
import { isConsentLaneList, type ConsentLane } from './overlord-consent.js';

/** The model classes the operator may choose for the Overlord (C45). */
export const OVERLORD_MODEL_CLASSES = ['fable', 'opus'] as const;
export type OverlordModelClass = (typeof OVERLORD_MODEL_CLASSES)[number];

/** What a pending attempt is: a first body (`designate`) or a replacement for a lost one (`rebind`, PR B). */
export const PENDING_KINDS = ['designate', 'rebind'] as const;
export type PendingKind = (typeof PENDING_KINDS)[number];

/** The designation's states the one sequence stamps (Overlord §10.4; sequence plan question 5): an attempt `pending`, a binding
 *  `live`, an attempt `failed` and a binding or attempt `retired`. The sequence's kind table reads this list, never a copy. */
export const DESIGNATION_SEQUENCE_STATES = ['pending', 'live', 'failed', 'retired'] as const;

/** How an attempt ended without going live; written on the row, read by the console and the board. */
export const ATTEMPT_OUTCOME_MAP = {
  'overlord-sandbox-unmet': 'a property of the sandbox check failed at the first start',
  'create-failed': 'ccd could not create the session or write its route record',
  'deadline-passed': 'the first start never reported before its deadline',
  'authority-unrecorded': 'the check held, but the authority journal refused the go-live record until the deadline',
  retired: 'the operator retired the Overlord while this attempt was pending',
  'consent-off': 'the start lane began this attempt, and its standing consent was no longer on when it went live (C83); it counts nowhere',
} as const;
export type AttemptOutcome = keyof typeof ATTEMPT_OUTCOME_MAP;
export const ATTEMPT_OUTCOMES: readonly AttemptOutcome[] = Object.keys(ATTEMPT_OUTCOME_MAP) as AttemptOutcome[];

/** ccd's words designate and rebind require (Q33, ruled; `project-add`, review M10; the keep-awake token is ccd arms A's
 *  `keep-awake-v1`, X8), then the create's own two (slug `designate-asks-the-create-words`), then ccd arms C2's `fresh-pick-v1` (review 2349 F10), so a
 *  fleet box rolled back below arms C refuses `capability-missing`. */
export const DESIGNATE_CCD_WORDS =
  ['pool-set', 'keep-awake-v1', 'hibernate-fresh', 'launch-surface-v1', 'project-add', 'ws-title-v1', 'ws-wrapper-v1', 'fresh-pick-v1'] as const;
/** The server's own words designate and rebind require (Q33: `continuity-v1`, W1a's last piece). */
export const DESIGNATE_SERVER_WORDS = ['continuity-v1'] as const;

/** The project every Overlord body lives in, and the title its workspace is created with. */
export const OVERLORD_PROJECT = 'overlord';
export const OVERLORD_TITLE = 'Overlord';

/** The one row, narrowed. `bound: null` and `pending: null` each say one thing, "no such binding"; `pending.generation`
 *  null says only that the create has not answered yet. */
export interface DesignationView {
  readonly bound: { readonly sessionId: string; readonly generation: string } | null;
  readonly pending: {
    readonly sessionId: string; readonly kind: PendingKind; readonly deadlineAt: number; readonly since: number;
    readonly actor: string; readonly generation: string | null;
    /** The pending actor's kind, issuer and strength beside its subject (gates A, review M4); absent from an older server. */
    readonly actorDetail?: ActorWire;
  } | null;
  readonly term: number; readonly designatedTerm: number;
  readonly model: OverlordModelClass; readonly accountPools: PoolSet;
  readonly pastIds: readonly string[]; readonly actor: string;
  /** The live actor's kind, issuer and strength beside `actor`, its subject (gates A, H3); absent from an older server. */
  readonly actorDetail?: ActorWire;
  readonly lastAttempt: { readonly sessionId: string; readonly outcome: AttemptOutcome; readonly at: number } | null;
  readonly stopsOwed: readonly string[];
}

/** X7: exactly three arms. `designated` is a live binding; `not-designated` is no row, or a row with no live binding
 *  (a pending-only row among them); `unmeasured` is a row or a database this reader cannot narrow. */
export type DesignationRead =
  | { readonly kind: 'designated'; readonly sessionId: string; readonly term: number; readonly row: DesignationView }
  | { readonly kind: 'not-designated'; readonly row: DesignationView | null }
  | { readonly kind: 'unmeasured'; readonly why: string };

/** What a settle of the pending body would read (`server/src/continuity/routes.ts#settleFactOf`): its newest start's stored report, with
 *  that start's generation and whether the sandbox check holds on it; no stored report yet; or a read that failed. */
export type SettleFact =
  | { readonly kind: 'reported'; readonly sessionId: string; readonly startId: number; readonly generation: string | null; readonly held: boolean }
  | { readonly kind: 'no-report' } | { readonly kind: 'unread'; readonly why: string };

/** One action of the deadline sweep (designation B, plan Task 7), decided by
 *  `pendingDeadlineOf` and run by the renewal act's acting side. */
export type AttemptAction =
  | { readonly kind: 'none' }
  | { readonly kind: 'resettle'; readonly sessionId: string; readonly startId: number }
  | { readonly kind: 'expire'; readonly sessionId: string; readonly outcome: 'deadline-passed' | 'authority-unrecorded' }
  | { readonly kind: 'drain'; readonly ids: readonly string[] };

/** `projectPlacement` with a set side (the index's Q5): the set's own answer, so no field of the project-side wire
 *  `ProjectPlacement` takes a new meaning (review M11). */
export type SetPlacement =
  | { readonly kind: 'projected'; readonly wrapper: string; readonly score: number }
  | { readonly kind: 'none'; readonly set: PoolSet }
  | { readonly kind: 'unmeasurable' };

/** Start the Overlord's body. `lanes` (auto-start PR 4, D-9429): the lanes Start now's form ticked under "Set these live too",
 *  in canonical form; present, the door records the start consent `on` with the body's class, set and these lanes once the body
 *  is made; absent (an older bundle, or a server that serves no consent), it records nothing. */
export interface DesignateBody { readonly model: OverlordModelClass; readonly accountPools: PoolSet; readonly lanes?: readonly ConsentLane[] }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** One reader of an account set from JSON: `{pools: string[], untagged: boolean}`, nothing else. The names are not
 *  checked against the pool-name pattern here: `poolSetSpelling` answers `unspellable` for a bad one, which the decider
 *  refuses as input. A name given twice is kept once, at its first place, so every door stores one spelling (review 2410 F3). */
export function parseAccountPools(v: unknown): PoolSet | null {
  if (!isRecord(v)) return null;
  const keys = Object.keys(v);
  if (keys.length !== 2 || !keys.includes('pools') || !keys.includes('untagged')) return null;
  const pools = v['pools'];
  const untagged = v['untagged'];
  if (!Array.isArray(pools) || !pools.every((p) => typeof p === 'string') || typeof untagged !== 'boolean') return null;
  return { pools: [...new Set(pools as string[])], untagged };
}

/** One reader of a model class word. */
export function parseOverlordModel(v: unknown): OverlordModelClass | null {
  return typeof v === 'string' && (OVERLORD_MODEL_CLASSES as readonly string[]).includes(v) ? (v as OverlordModelClass) : null;
}

/** The designate door's body: `{model, accountPools}`, with an optional `lanes` in canonical form (`isConsentLaneList`: consent
 *  lanes, sorted, none twice), and no other key; anything else is `null` (400 `bad-request`). An absent `lanes` stays absent,
 *  never `[]`: the two mean "record nothing" and "record the consent with no lane". */
export function parseDesignateBody(v: unknown): DesignateBody | null {
  if (!isRecord(v)) return null;
  const keys = Object.keys(v);
  const withLanes = keys.includes('lanes');
  if (keys.length !== (withLanes ? 3 : 2) || !keys.includes('model') || !keys.includes('accountPools')) return null;
  const model = parseOverlordModel(v['model']);
  const accountPools = parseAccountPools(v['accountPools']);
  if (model === null || accountPools === null) return null;
  if (!withLanes) return { model, accountPools };
  const lanes = v['lanes'];
  return isConsentLaneList(lanes) ? { model, accountPools, lanes: [...lanes] } : null;
}

/** The model class Settings door's body (plan Task 8): `{model}` and no other key; anything else is `null` (400). */
export function parseModelBody(v: unknown): OverlordModelClass | null {
  if (!isRecord(v) || Object.keys(v).length !== 1) return null;
  return parseOverlordModel(v['model']);
}

/** The account set Settings door's body (plan Task 9): `{accountPools}` and no other key; anything else is `null` (400). */
export function parseAccountSetBody(v: unknown): PoolSet | null {
  if (!isRecord(v) || Object.keys(v).length !== 1) return null;
  return parseAccountPools(v['accountPools']);
}

/** The binding a rebind's caller saw: the bound session and the designation's term (home C, slug
 *  `forced-rebind-names-the-session-it-stops`). The door compares it with its own read and never acts on it. */
export interface RebindSaw { readonly sessionId: string; readonly term: number }

/** Rebind's body (designation B, plan Task 6): `{}`, `{force: boolean}`, or `{force, sessionId, term}` with both or neither of
 *  the pair, and no other key; an absent body is `{}`. Anything else is `null` (400), a term that is not a non-negative whole
 *  number and a session id of no session's shape included. `force` lifts only the alive step, and stops the old body after
 *  every other check has passed. `saw` is present only when the pair was sent. */
export function parseRebindBody(v: unknown): { readonly force: boolean; readonly saw?: RebindSaw } | null {
  if (v === undefined || v === null) return { force: false };
  if (!isRecord(v)) return null;
  const keys = Object.keys(v);
  if (keys.length === 0) return { force: false };
  if (keys.length === 1) return typeof v['force'] === 'boolean' ? { force: v['force'] } : null;
  if (keys.length !== 3 || typeof v['force'] !== 'boolean') return null;
  const sessionId = v['sessionId'];
  const term = v['term'];
  if (typeof sessionId !== 'string' || !isSessionIdShape(sessionId)) return null;
  if (typeof term !== 'number' || !Number.isSafeInteger(term) || term < 0) return null;
  return { force: v['force'], saw: { sessionId, term } };
}
