// Programme limits (docs/superpowers/specs/2026-12-07-programme-limits-design.md §2.3): where a review's follow-up goes.
// The two plan doors that add tickets (`plan ticket-add`, `plan put`) ask here before today's checks. It reads the facts
// (`fromRun`'s run and the named epic), asks `followUpVerdict`, and acts by the mode: `on` refuses, `shadow` records and
// lets today's checks decide, `off` only places. In every mode a follow-up that names `fromRun` and no epic is placed in
// the run's epic.
import type { CoordStore } from './store.js';
import type { PlanStorePort, StoredPlan } from './planStore.js';
import type { PlanTicketBody } from '../../../shared/plan.js';
import type { LimitDoor } from '../../../shared/programme-limits.js';
import { followUpVerdict, modeActs, type FollowUpEpic } from './programmeLimits.js';

export type FollowUpPlacement =
  | { ok: true; epicKey: string | null }
  | { ok: false; refuse: 'follow-up-needs-run' | 'follow-up-epic' | 'plan-bad-body'; detail: string };

export function placeFollowUp(i: {
  coord: CoordStore; plan: PlanStorePort; stored: StoredPlan; slug: string; epicKey: string | null; ticket: PlanTicketBody;
  door: Extract<LimitDoor, 'ticket-add' | 'plan-put'>; now: number;
  /** A put's follow-up nested in an epic the same put adds: the epic is this programme's, so only `fromRun` is judged. */
  newEpic?: boolean;
}): FollowUpPlacement {
  if (i.ticket.kind !== 'follow-up') return { ok: true, epicKey: i.epicKey };
  const acts = modeActs(i.coord.limitsMode());
  const fromRun = i.ticket.fromRun === undefined ? 'absent' as const : i.plan.runPlanFacts(i.ticket.fromRun);
  let named: FollowUpEpic | null = null;
  if (i.epicKey !== null) {
    const own = i.stored.epics.find((e) => e.key === i.epicKey);
    named = i.newEpic === true ? { id: -1, program: i.slug, state: 'active' } : own !== undefined ? { id: own.id, program: i.slug, state: own.state } : i.plan.foreignEpicByKey(i.slug, i.epicKey);
    // A key that names no epic anywhere is today's `unknown-epic`, the door's own.
    if (named === null) return { ok: true, epicKey: i.epicKey };
  }
  const v = followUpVerdict({ slug: i.slug, fromRun, namedEpic: named });
  if (v.ok) {
    const key = i.epicKey ?? i.stored.epics.find((e) => e.id === v.epicId)?.key;
    return key === undefined ? { ok: false, refuse: 'follow-up-needs-run', detail: 'the run\'s epic is not in this plan; name one' } : { ok: true, epicKey: key };
  }
  if (acts.record) i.coord.recordLimitWould({ program: i.slug, door: i.door, code: v.refused, subject: i.ticket.key, at: i.now });
  if (acts.refuse) return { ok: false, refuse: v.refused, detail: v.detail };
  // Shadow and off: today's checks decide, which need an epic.
  return i.epicKey === null ? { ok: false, refuse: 'plan-bad-body', detail: v.detail } : { ok: true, epicKey: i.epicKey };
}
