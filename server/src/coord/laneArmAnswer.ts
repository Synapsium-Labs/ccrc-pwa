// The Shadow lanes door's refusal answers, written once (overlord wave 311, switch items). L4 delivery, context C5: it owns
// the reply and decides nothing; `laneArm.ts#decideLaneArmPost` (L1) decides. Two doors send through it: the Shadow lanes
// door (`POST /api/coord/lane-arm`, `routes.ts`) and the switch item's arm of the operator's act (`POST /api/items/:id/act`,
// `ledgersRoutes.ts`), so a refusal of the one decision answers the same status and body at both, by construction.
import type { FastifyReply } from 'fastify';
import { LANE_ARM_TEXT } from '../../../shared/lane-arm.js';
import { refuseRoute } from '../refuse.js';
import type { LaneArmPostVerdict } from './laneArm.js';

/** Every verdict of the Shadow lanes decision that is not a write. */
export type LaneArmRefusalVerdict = Exclude<LaneArmPostVerdict, { kind: 'write' }>;

/** Sends a refusal exactly as the Shadow lanes door answers it: 409 `lane-gated` with the gate's reason, 409
 *  `baseline-missing` with its words, 403 `sign-in-unarmed`, 503 `state-unreadable` with the detail, and the 409
 *  `confirm-required` body with the facts and the key that binds them. */
export function sendLaneArmRefusal(reply: FastifyReply, verdict: LaneArmRefusalVerdict): FastifyReply {
  switch (verdict.kind) {
    case 'gated': return refuseRoute(reply, 'lane-gated', { detail: verdict.reason });
    case 'baseline-missing': return refuseRoute(reply, 'baseline-missing', { detail: LANE_ARM_TEXT.baselineMissing });
    case 'sign-in-unarmed': return refuseRoute(reply, 'sign-in-unarmed');
    case 'unreadable': return refuseRoute(reply, 'state-unreadable', { detail: verdict.detail });
    case 'confirm': return reply.code(409).send(verdict.body);
  }
}
