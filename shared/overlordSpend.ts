// What the Overlord's own session costs, on the readiness read (Overlord spec §5.6 "What it cost", Table 4a's row 1; plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-home-requests.md` Task 2, HQ9). Ring L0, context C5 (Coordination). It
// imports only another `shared/` file's types, never `node:*`, because the PWA bundles it.
//
// ADDITIVE ON THE WIRE. `GET /api/overlord/readiness` answers `spend` beside `ReadinessWire`'s fields; an older server omits it.
// `readinessSpendOf` is the field's one reader: absent is `absent` (draw nothing), a value this build cannot read is
// `unreadable`, never a zero.
//
// NEVER ZERO FOR UNREAD. The figure is the bound session's live usage reading for its current generation (`scope:
// 'generation'`), judged by the closed run's spend tests (`server/src/coord/spend.ts#overlordSpendOf`). Every reason it is not
// measured is its own word.
import type { ReadinessWire } from './overlord-readiness.js';
import type { ReadFailure } from './agent-protocol.js';

/** Why the Overlord's spend is not measured: no session is bound, the designation could not be read, the session has no reading,
 *  the usage sweep's read failed or has not run yet in this process, or the reading fails the freshness or conversation test. */
export const OVERLORD_SPEND_UNMEASURED_MAP = {
  unbound: 'no session is bound as the Overlord',
  'designation-unmeasured': 'the designation could not be read',
  absent: 'the bound session has no usage reading',
  unreadable: "the usage sweep's read of the session failed",
  'not-ready': 'the usage sweep has not run yet in this process',
  stale: 'the reading is older than the work since, or from another conversation',
} as const;
export type OverlordSpendUnmeasured = keyof typeof OVERLORD_SPEND_UNMEASURED_MAP;
export const OVERLORD_SPEND_UNMEASURED = Object.keys(OVERLORD_SPEND_UNMEASURED_MAP) as readonly OverlordSpendUnmeasured[];
export const isOverlordSpendUnmeasured = (v: unknown): v is OverlordSpendUnmeasured =>
  typeof v === 'string' && Object.hasOwn(OVERLORD_SPEND_UNMEASURED_MAP, v);

export type OverlordSpend =
  | {
    readonly kind: 'measured'; readonly cost: number; readonly byClass: Readonly<Record<string, number>>; readonly at: number;
    readonly scope: 'generation';
  }
  | { readonly kind: 'unmeasured'; readonly why: OverlordSpendUnmeasured };

/** What one request cost (HQ8): forecasts B's spend shape without `perWaveMedian`, summed by `spendOfRuns` over the runs
 *  that carry the request's id. `total` is null when nothing was measured, never 0; `runsUnmeasured` counts the runs that
 *  could not be. The coordinator's own session is never summed, and each run's class is the class at its close. */
export interface RequestSpend {
  readonly total: number | null; readonly byClass: Readonly<Record<string, number>>; readonly runsUnmeasured: number;
  readonly attributed: true; readonly coordinatorExcluded: true; readonly classAtClose: true;
}

/** What the readiness read answers: the readiness piece's wire, and the Overlord's spend beside it when this server carries it. */
export type ReadinessWithSpend = ReadinessWire & { readonly spend?: OverlordSpend };

const isCostMap = (v: unknown): v is Readonly<Record<string, number>> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
  && Object.values(v as Record<string, unknown>).every((n) => typeof n === 'number' && Number.isFinite(n));

/** The one reader of the readiness answer's `spend`: `absent` from an older server, `unreadable` for a shape this build cannot
 *  read. */
export function readinessSpendOf(answer: { readonly spend?: unknown }): OverlordSpend | ReadFailure {
  if (!Object.hasOwn(answer, 'spend') || answer.spend === undefined) return 'absent';
  const s = answer.spend as Record<string, unknown> | null;
  if (typeof s !== 'object' || s === null) return 'unreadable';
  if (s.kind === 'unmeasured') return isOverlordSpendUnmeasured(s.why) ? { kind: 'unmeasured', why: s.why } : 'unreadable';
  if (s.kind !== 'measured' || s.scope !== 'generation') return 'unreadable';
  if (typeof s.cost !== 'number' || !Number.isFinite(s.cost) || typeof s.at !== 'number' || !isCostMap(s.byClass)) return 'unreadable';
  return { kind: 'measured', cost: s.cost, byClass: s.byClass, at: s.at, scope: 'generation' };
}
