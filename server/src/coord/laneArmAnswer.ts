// The Shadow lanes door's refusal answers and its write, each written once (overlord wave 311, switch items). L4 delivery,
// context C5: it owns the reply and the write, and decides nothing; `laneArm.ts` (L1) decides. Two doors send their refusals
// through it: the Shadow lanes door (`POST /api/coord/lane-arm`, `routes.ts`) and the switch item's arm of the operator's act
// (`POST /api/items/:id/act`, `ledgersRoutes.ts`), so a refusal of the one decision answers the same status and body at both,
// by construction. Three writers write a decided switch through it (`writeLaneArm`): those two and the coordinator's Live door
// (`POST /api/continuity/quiz-baseline/live`, `quizRoutes.ts`), so the write and its feed row are one sequence (review 4828 D).
import type { FastifyReply } from 'fastify';
import { LANE_ARM_FEED_TITLE, LANE_ARM_TEXT, type LaneArmChoice, type LaneArmLane, type LaneArmRowView } from '../../../shared/lane-arm.js';
import type { NoticeSink } from '../notice.js';
import { refuseRoute } from '../refuse.js';
import { laneArmChangeLine, laneArmRowViewOf, type LaneArmPostVerdict } from './laneArm.js';
import type { CoordStore } from './store.js';

/** A decided switch, written: the store's one write, then, when the row changed, one record-only feed row naming the actor
 *  (`laneArmChangeLine`). `degraded` is the writer's sentence for a failed feed archive. A record-only notice records nothing
 *  without a feed log (`notice.ts#notify`), so no writer guards the call. Answers the row as it reads after the write. */
export function writeLaneArm(coord: Pick<CoordStore, 'setLaneArm'>, notice: NoticeSink, w: {
  readonly lane: LaneArmLane; readonly choice: LaneArmChoice; readonly before: LaneArmRowView; readonly actor: string;
  readonly at: number; readonly degraded: string;
}): LaneArmRowView {
  const after = laneArmRowViewOf(w.lane, coord.setLaneArm(w.lane, w.choice, w.at));
  const change = laneArmChangeLine(w.before, after, w.actor);
  if (change !== null) {
    notice({ kind: 'coord', sessionId: '', title: LANE_ARM_FEED_TITLE.changed, body: change, runId: null }, 'record-only', { degraded: w.degraded });
  }
  return after;
}

/** Every verdict of the Shadow lanes decision that is not a write. */
export type LaneArmRefusalVerdict = Exclude<LaneArmPostVerdict, { kind: 'write' }>;

/** Sends a refusal exactly as the Shadow lanes door answers it: 409 `lane-gated` with the gate's reason, 409
 *  `baseline-missing` with its words, 409 `shadow-record-short` with the count read and the floor (Kit wave 15), 403
 *  `sign-in-unarmed`, 503 `state-unreadable` with the detail, and the 409 `confirm-required` body with the facts and the key
 *  that binds them. */
export function sendLaneArmRefusal(reply: FastifyReply, verdict: LaneArmRefusalVerdict): FastifyReply {
  switch (verdict.kind) {
    case 'gated': return refuseRoute(reply, 'lane-gated', { detail: verdict.reason });
    case 'baseline-missing': return refuseRoute(reply, 'baseline-missing', { detail: LANE_ARM_TEXT.baselineMissing });
    case 'shadow-record-short': return refuseRoute(reply, 'shadow-record-short', { detail: LANE_ARM_TEXT.recordShort(verdict.count, verdict.min) });
    case 'sign-in-unarmed': return refuseRoute(reply, 'sign-in-unarmed');
    case 'unreadable': return refuseRoute(reply, 'state-unreadable', { detail: verdict.detail });
    case 'confirm': return reply.code(409).send(verdict.body);
  }
}
