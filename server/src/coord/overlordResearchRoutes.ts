// The Overlord's research ask door, in shadow (Overlord spec §3.9 C93, C95; plan
// docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md, Task 8). Ring L4, context C5: one box-token machine lane behind
// the Overlord gate, `POST /api/overlord/research`. The file is its own because each box-token Overlord door's routes file is a
// census lane source of its own (C15).
//
// THE FORM (`overlord-gate-census.test.ts`), as the name pool door's: the registration's `onRequest` checks the box token and
// nothing else; the handler parses `byId` and `byUuid`, asks the ONE gate with its own row's key and returns on `refused` or
// `replay`, and only then reads the body or a store. The row is `others: 'refuse'` and `write: true`, so a caller that is not
// the designated session is refused at step 1, and the fence, the witness and the counter run before any check: a forged
// attribution records nothing and counts nothing. The row is `act: null`, so the gate does not look the operation key up; this
// door reads it itself, and the private store dedupes on it (a retry answers the first id).
//
// NOTHING LEAVES. In this build every ask takes the shadow arm whatever the `overlord-research` row reads: the row carries a
// gate text until the research lane's last pull request, so it cannot read live, and a row that somehow reads live (a test
// seam lifts the gate) is logged once and still recorded in shadow, because this build has no live arm. The file imports no
// fetcher, no name lookup, no session host and no mail sender (`research-callers.test.ts` holds that over its imports).
//
// The handler reads facts and asks deciders (`researchAsk.ts`, `egressThrottle.ts`, L1); it decides nothing. The question, its
// egress count and the door's ledger line are written in ONE private-store transaction (`recordResearchAsk`), through the read
// runner's `write` arm, so no question stands without its line. Every call that passes the shape is answered the same
// `{ ok, answer: 'research-shadow', id }`: never a check's word (question 4), and never a part of the question.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { refuseRoute } from '../refuse.js';
import { OP_KEY_HEADER, OP_KEY_SHAPE } from '../../../shared/continuity-door.js';
import { OVERLORD_RESEARCH_LANE, laneArmGate } from '../../../shared/lane-arm.js';
import { RESEARCH_SHADOW, RESEARCH_THROTTLED } from '../../../shared/research.js';
import type { OperatorModelStore } from '../operatorModel/store.js';
import { MAIL_TOKEN_HEADER, checkMailToken, type BoxTokenHolder } from './token.js';
import type { overlordGateRun } from './overlordGateRun.js';
import { TOKEN_DETAIL, callerOf, overlordRow } from './overlordInboxRoutes.js';
import type { ReadComposed, runOverlordRead } from './overlordRead.js';
import { laneArmRowViewOf, type LaneArmRead } from './laneArm.js';
import { egressThrottleVerdict, egressWindowStart } from './egressThrottle.js';
import { researchShadowAskVerdict } from './researchAsk.js';
import { questionOf, type QuestionFacts } from './researchQuestion.js';

export interface OverlordResearchRoutesDeps {
  /** The box token, read at request time as every lane reads it; null is a server never given one (refuses every call). */
  readonly mailToken: () => string | BoxTokenHolder | null;
  /** The Overlord gate's runner (`overlordGateRun`, built once in `server.ts`). */
  readonly gate: ReturnType<typeof overlordGateRun>;
  /** The one read runner (`runOverlordRead`, built once in `server.ts`). */
  readonly readRunner: ReturnType<typeof runOverlordRead>;
  /** The private store's research write and the throttle's count, or undefined on a server that never opened it. */
  readonly store: Pick<OperatorModelStore, 'recordResearchAsk' | 'egressRefusalsSince'> | undefined;
  /** The `overlord-research` row as `CoordStore.laneArmSetting` reads it (a server with no coordination store answers absent). */
  readonly laneArm: () => LaneArmRead;
  /** The row's gate: `laneArmGate`'s text in every build; a test passes null to drive the row live. */
  readonly laneGate?: string | null;
  /** The checks' facts, measured now (`researchFactsOf`, L3). A throw is an unmeasured read. */
  readonly facts: () => QuestionFacts;
  /** The secret masker over a text: the recorded question passes it. */
  readonly maskText: (text: string) => string;
  readonly now: () => number;
}

const errWord = (err: unknown): string => (typeof err === 'object' && err !== null && 'error' in err ? String((err as { error: unknown }).error) : 'error');

export function registerOverlordResearchRoutes(app: FastifyInstance, deps: OverlordResearchRoutesDeps): void {
  let liveLogged = false;

  /**
   * `POST /api/overlord/research { byId, byUuid, ask, fields, seeds? }`, with an optional operation key header: one question,
   * recorded in shadow. The token, the body's caller pair, THE GATE with the fence and the witness; then the operation key's
   * shape and the question's (`questionOf`): either malformed is 400 `bad-request` and records nothing. Then, through the read
   * runner (the ceiling, the turn state): the throttle's count, the facts, `researchShadowAskVerdict`, and one transaction that
   * records the question, its egress count and the line. The answer is `{ ok: true, answer: 'research-shadow', id }`.
   */
  app.post('/api/overlord/research', {
    config: { rateLimit: { max: 1200, timeWindow: '1 minute' } },
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/overlord/research');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const c = callerOf(req.body);
    if (!c.ok) return refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' });
    const g = await deps.gate(req, reply, 'research', { sessionId: c.id, uuid: c.uuid, uuidField: 'byUuid' });
    if (g.kind === 'refused' || g.kind === 'replay') return reply;
    if (g.kind !== 'pass') return refuseRoute(reply, 'unavailable', { detail: 'the gate did not pass the call' });
    const rawKey = req.headers[OP_KEY_HEADER];
    if (rawKey !== undefined && (typeof rawKey !== 'string' || !OP_KEY_SHAPE.test(rawKey))) {
      return refuseRoute(reply, 'bad-request', { detail: 'the operation key' });
    }
    const opKey = typeof rawKey === 'string' ? rawKey : null;
    // The caller's pair is the gate's; the question is the rest of the body.
    const { byId: _id, byUuid: _uuid, ...question } = req.body as Record<string, unknown>;
    if (typeof questionOf(question) === 'string') return refuseRoute(reply, 'bad-request', { detail: 'ask, fields and seeds' });
    const store = deps.store;
    if (store === undefined) return refuseRoute(reply, 'unavailable', { detail: 'the private store is not open' });
    const gateText = deps.laneGate === undefined ? laneArmGate(OVERLORD_RESEARCH_LANE) : deps.laneGate;
    let laneRead: LaneArmRead;
    try { laneRead = deps.laneArm(); } catch { laneRead = { kind: 'unreadable', detail: 'the row could not be read' }; }
    if (laneArmRowViewOf(OVERLORD_RESEARCH_LANE, laneRead, gateText).live && !liveLogged) {
      liveLogged = true;
      console.warn('ccrc-server: the overlord-research row reads live, and this build has no live research arm: every ask is recorded in shadow');
    }
    const generation = g.generation === null ? null : g.generation.n;
    return deps.readRunner(req, reply, {
      door: 'research', pass: g, row: overlordRow('research'),
      compose: (): ReadComposed => {
        const now = deps.now();
        const counted = store.egressRefusalsSince(egressWindowStart(now));
        const throttle = egressThrottleVerdict(counted.kind === 'measured' ? counted.value : 'unmeasured', now);
        const v = researchShadowAskVerdict(question, { question: deps.facts(), throttled: throttle.throttled, maskText: deps.maskText });
        if (v.kind === 'malformed') return { kind: 'refuse', word: 'bad-request', detail: 'ask, fields and seeds', scope: 'question', outcome: 'malformed' };
        const throttled = v.verdicts.refused === RESEARCH_THROTTLED;
        return {
          kind: 'write', scope: 'question', outcome: RESEARCH_SHADOW,
          write: (line) => {
            const wrote = store.recordResearchAsk({
              at: now, generation, opKey, mode: 'shadow', question: v.question, verdicts: v.verdicts, state: v.state,
              egress: v.countsEgress || throttled ? { door: 'research', throttled } : null,
            }, line);
            if (!wrote.ok) {
              console.warn(`ccrc-server: the research ask door's write failed (${errWord(wrote)})`);
              return { ok: false };
            }
            return { ok: true, body: { ok: true, answer: v.answer, id: wrote.value.id } };
          },
        };
      },
    });
  });
}
