// The coordinator's request doors (Overlord W2; plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-coordinator-doors.md
// Tasks 2 and 3, RD1 to RD13). L4 delivery, context C5 Coordination: the owning coordinator answers a relayed request through
// four typed doors, `ack`, `decline`, `blocked` and `failed`. Each door reads, asks and writes; it decides nothing. The bodies,
// the counter rule, the cycle and the answer to a refused plan are `requestAnswers.ts`'s (L1); every move goes through the
// request record's one move writer (`planRequestMoveInTx`, then `applyRequestMoveInTx`); every line of news goes through its one
// stamp (`stampRequestNewsInTx`). A lane source of its own for every census, registered from `registerCoordRoutes`.
//
// THE ORDER (RD1, Figure 1): the box token, before any await; the capability word (`overlord-route-v1`, 501 `capability-missing`
// until it ships, RD2); not configured; the path's id, `byId` and `byUuid`; the masked body through its decider; attribution;
// for `ack` only, the read-back's ask of the decision model, before the transaction as `gatherDecisions` requires (RD12); then
// one `tx()` that reads the request, holds the caller to its owner (RD3), decides the move and writes it. A refusal at any step
// writes nothing.
//
// ONE RULE FOR A REQUEST THAT IS NOT THE CALLER'S (RD3, ruled F12): no request, no owner, and an owner the caller does not
// coordinate all answer `request-not-yours` with the same detail, so a door never says whether another programme's request
// exists. A read that throws is `run-unreadable`, never that word. A refusal and a log line carry ids and words, never a
// request's text, a reason's free text or a proposed test.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { refuseRoute } from '../refuse.js';
import {
  REQUEST_UNREAD_DETAIL, requestNotYoursDetail, requestOwnerReadOf,
} from './requestMail.js';
import {
  applyRequestMoveInTx, citedMessagesForBoot, dependencyEdges, planRequestMoveInTx, requestById, stampRequestNewsInTx,
  type RequestMoveInput, type RequestMoveRow, type RequestRow,
} from './overlordRequestStore.js';
import {
  ackBodyOf, blockedBodyOf, counterVerdict, declineBodyOf, declineNewsOf, dependencyCycle, dependsOnNode, failedBodyOf,
  maskAnswerBody, ownerCounterCount, ownerMoveAnswer, readbackAsk, type AckBody, type CounterEntry, type DeclineBody, type DependsOn,
} from './requestAnswers.js';
import { gatherDecisions, type DecisionAskDeps } from './decisionModelAsk.js';
import type { DecisionRowId } from '../../../shared/decisionModel.js';
import type { RouteRefusal } from '../../../shared/refusal.js';
import { SERVER_CAPS } from '../../../shared/api.js';
import { tx } from './db.js';
import type { CoordStore } from './store.js';

/** The word that opens these doors (§11.4, RD2). It is not yet a server capability: `overlord-route-v1` moves it into
 *  `SERVER_CAP_MAP`, so until then every door answers `capability-missing`. */
export const REQUEST_DOORS_CAP = 'overlord-route-v1';

/** What the doors need. `requireMailToken` and `requireAttribution` are `registerCoordRoutes`'s own closures, so the gate and the
 *  sender check are one implementation for every lane. `ask` is decision model A's (`deps.decisions.ask`); absent, the read-back
 *  asks nothing. `serverCaps` is the server's own words, `SERVER_CAPS`, unless given: a test widens it (RD2). */
export interface RequestRoutesDeps {
  coord: CoordStore | undefined;
  requireMailToken: (req: FastifyRequest, reply: FastifyReply, route: string) => boolean;
  requireAttribution: (reply: FastifyReply, whoId: string, whoUuid: string, uuidField: 'byUuid') => Promise<boolean>;
  masker: { maskText(text: string): string };
  ask: DecisionAskDeps | undefined;
  serverCaps?: ReadonlySet<string>;
  now: () => number;
}

const READBACK_ROWS: readonly DecisionRowId[] = ['readback.omits', 'readback.adds'];
const ID_RE = /^[1-9][0-9]*$/;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** What one transaction answered: the row and the moves it wrote, or a refusal to send, or a reference the store does not hold. */
type TxAnswer =
  | { ok: true; row: RequestRow; moves: RequestMoveRow[] }
  | { ok: false; word: RouteRefusal; extra: Record<string, unknown> };

/** A read the transaction could not make before it wrote anything: the request record, its owner, the caller's claim, its
 *  counters or the dependency graph. Thrown out of the `tx()` so it rolls back, and answered `run-unreadable`. */
class ReadUnmeasured extends Error {}
const measured = <T>(read: () => T): T => { try { return read(); } catch (err) { throw new ReadUnmeasured(errText(err)); } };

/** The `needs-you` move of the owner's second counter is the server's (RD7), the one `'server'` move in this file. */
const SECOND_COUNTER_ACTOR_ID = 'server';

/** A plan refused: the one decider's answer (`ownerMoveAnswer`), with the row and its last move beside `bad-transition` (RD8). */
function refusedPlan(id: number, why: string, row: RequestRow | null, lastMove: RequestMoveRow | null): TxAnswer {
  const a = ownerMoveAnswer(why);
  if (a.kind === 'bug') throw new Error(`request ${id}: the move plan refused ${a.why}`);
  if (a.word === 'request-not-yours') return { ok: false, word: 'request-not-yours', extra: { detail: requestNotYoursDetail(id) } };
  return { ok: false, word: 'bad-transition', extra: { detail: a.detail, request: row, lastMove } };
}

export function registerRequestRoutes(app: FastifyInstance, deps: RequestRoutesDeps): void {
  const serverCaps: ReadonlySet<string> = deps.serverCaps ?? new Set<string>(SERVER_CAPS);
  /** Gates 2 and 3 of RD1, shared by the four doors after each has checked the box token as its first statement (gate 1, before
   *  any await, in the handler itself so every census reads it there). Answers the caller's pair and the request id, or null once
   *  it has refused. */
  const gate = (req: FastifyRequest, reply: FastifyReply):
    { coord: CoordStore; id: number; byId: string; byUuid: string; raw: unknown } | null => {
    if (!serverCaps.has(REQUEST_DOORS_CAP)) {
      refuseRoute(reply, 'capability-missing', { detail: `these doors open with ${REQUEST_DOORS_CAP}`, capability: REQUEST_DOORS_CAP });
      return null;
    }
    const coord = deps.coord;
    if (!coord) { refuseRoute(reply, 'not-configured'); return null; }
    const idText = (req.params as { id: string }).id;
    if (!ID_RE.test(idText) || !Number.isSafeInteger(Number(idText))) {
      refuseRoute(reply, 'bad-request', { detail: 'the request is a positive integer id' });
      return null;
    }
    const body = req.body;
    const byId = isObject(body) ? body['byId'] : undefined;
    const byUuid = isObject(body) ? body['byUuid'] : undefined;
    if (typeof byId !== 'string' || byId === '' || typeof byUuid !== 'string' || byUuid === '') {
      refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid are required strings' });
      return null;
    }
    return { coord, id: Number(idText), byId, byUuid, raw: maskAnswerBody(body, (t) => deps.masker.maskText(t)) };
  };

  /** Inside the transaction: the request, its owner and the caller's claim on that owner (RD3). Answers the row and its owner,
   *  or the refusal. A read that throws goes on to the caller's catch as `run-unreadable`. */
  const ownedBy = (coord: CoordStore, id: number, byId: string, byUuid: string):
    { ok: true; row: RequestRow; owner: string } | { ok: false; answer: TxAnswer } => {
    const row = requestById(coord.db, id);
    const read = requestOwnerReadOf(row);
    const notYours: TxAnswer = { ok: false, word: 'request-not-yours', extra: { detail: requestNotYoursDetail(id) } };
    if (read.kind !== 'owned' || row === 'absent') return { ok: false, answer: notYours };
    if (!coord.claimsProgramme(byId, read.owner, byUuid)) return { ok: false, answer: notYours };
    return { ok: true, row, owner: read.owner };
  };

  /** One planned and applied move, with actor `'owner'`: the coordinator answers its own request (RD4). */
  const ownerMove = (coord: CoordStore, m: Omit<RequestMoveInput, 'actor'>): { ok: true; move: RequestMoveRow; row: RequestRow }
    | { ok: false; answer: TxAnswer } => {
    const p = planRequestMoveInTx(coord.db, { ...m, actor: 'owner' });
    if (!p.ok) return { ok: false, answer: refusedPlan(m.id, p.why, p.row, p.lastMove) };
    const done = applyRequestMoveInTx(coord.db, p.plan, null);
    return { ok: true, move: done.move, row: done.row };
  };

  /** Runs one door's transaction and sends its answer. A throw rolls the whole `tx()` back: a read that threw before any write is
   *  `run-unreadable`, anything after is a programming error, answered 500 and logged with the ids alone. */
  const answer = (reply: FastifyReply, coord: CoordStore, door: string, id: number, body: () => TxAnswer): FastifyReply => {
    let out: TxAnswer;
    try {
      out = tx(coord.db, body);
    } catch (err) {
      if (err instanceof ReadUnmeasured) return refuseRoute(reply, 'run-unreadable', { detail: REQUEST_UNREAD_DETAIL });
      console.warn(`ccrc-server: request door ${door}: request ${id}: the transaction failed and was rolled back: ${errText(err)}`);
      return refuseRoute(reply, 'internal', { detail: `the ${door} door failed for request ${id}; nothing was written` });
    }
    if (!out.ok) return refuseRoute(reply, out.word, out.extra);
    return reply.code(200).send({ ok: true, request: out.row, moves: out.moves });
  };

  // ── ack: the read-back (RD5 to RD7, RD12) ──────────────────────────────────────────────────────────────────────────
  app.post('/api/requests/:id/ack', async (req, reply) => {
    if (!deps.requireMailToken(req, reply, 'POST /api/requests/:id/ack')) return reply;
    const g = gate(req, reply);
    if (g === null) return reply;
    const parsed = ackBodyOf(g.raw);
    if (!parsed.ok) return refuseRoute(reply, parsed.word, { detail: parsed.detail });
    if (!(await deps.requireAttribution(reply, g.byId, g.byUuid, 'byUuid'))) return reply;
    await askReadback(g.coord, g.id, g.byId, g.byUuid, parsed.body);
    const now = deps.now();
    return answer(reply, g.coord, 'ack', g.id, () => {
      const o = measured(() => ownedBy(g.coord, g.id, g.byId, g.byUuid));
      if (!o.ok) return o.answer;
      return ackInTx(g.coord, g.id, g.byId, o.row, o.owner, parsed.body, now);
    });
  });

  /** The read-back's ask (RD12), before the transaction. Asked only for a request the caller owns, read once outside the
   *  transaction; the transaction holds the caller to its owner again, so a request that changed hands in between is refused
   *  there (a TOCTOU re-check, never a second rule). The answer is a record only: in `shadow` it shows nowhere and changes no
   *  move, so a failed ask is logged and the read-back goes on. */
  const askReadback = async (coord: CoordStore, id: number, byId: string, byUuid: string, body: AckBody): Promise<void> => {
    if (deps.ask === undefined) return;
    try {
      const o = ownedBy(coord, id, byId, byUuid);
      if (!o.ok) return;
      // The request's cited message ids, through the store's reader of every citation (`citedMessagesForBoot`), filtered to this
      // request: no second reader of the rows. An unmeasured read asks nothing, since the catalogue's `request` field is required.
      const read = citedMessagesForBoot(coord.db);
      if (read.kind === 'unmeasured') {
        console.warn(`ccrc-server: request door ack: request ${id}: its citations could not be read; the read-back asked nothing`);
        return;
      }
      const cited = read.kind === 'absent' ? [] : read.citing.filter((c) => c.requestId === id).map((c) => c.messageId);
      const a = readbackAsk({ id, revision: body.revision, doneTest: o.row.doneTest, cited, body });
      await gatherDecisions(deps.ask, {
        rows: READBACK_ROWS,
        fields: new Map(READBACK_ROWS.map((r) => [r, a.fields] as const)),
        refs: new Map(READBACK_ROWS.map((r) => [r, a.refs] as const)),
      });
    } catch (err) {
      console.warn(`ccrc-server: request door ack: request ${id}: the read-back's decision ask failed: ${errText(err)}`);
    }
  };

  /** The ack's moves (RD5 to RD7): an accept moves `acknowledge` with its promise; a counter moves `counter` and appends its
   *  entry, and the owner's second counter moves `needs-you` in the same transaction, planned on the revision the first apply
   *  returned. The outcome becomes the request's line of news. */
  const ackInTx = (coord: CoordStore, id: number, by: string, row: RequestRow, owner: string, body: AckBody, now: number): TxAnswer => {
    const base = { id, actorId: by, at: now, expectRevision: body.revision };
    if (body.answer.kind === 'accept') {
      const m = ownerMove(coord, { ...base, move: 'acknowledge', reason: null, promiseAt: now + body.answer.firstNewsMs, set: {} });
      if (!m.ok) return m.answer;
      stampRequestNewsInTx(coord.db, id, body.outcome, now);
      return { ok: true, row: reread(coord, id), moves: [m.move] };
    }
    const count = ownerCounterCount(row.counters, owner);
    if (count.kind === 'unreadable') throw new ReadUnmeasured(`request ${id}: its counters could not be read`);
    const entry: CounterEntry = { at: now, owner, proposed: body.answer.proposed, why: body.answer.why };
    const first = ownerMove(coord, { ...base, move: 'counter', reason: null, promiseAt: null, set: { counters: entry } });
    if (!first.ok) return first.answer;
    const moves = [first.move];
    if (counterVerdict(count.n) === 'needs-you') {
      const p = planRequestMoveInTx(coord.db, { id, move: 'needs-you', actor: 'server', actorId: SECOND_COUNTER_ACTOR_ID, at: now,
        expectRevision: first.row.revision, reason: 'two-counters', promiseAt: null, set: {} });
      if (!p.ok) throw new Error(`request ${id}: the second counter's needs-you plan refused ${p.why}`);
      moves.push(applyRequestMoveInTx(coord.db, p.plan, null).move);
    }
    stampRequestNewsInTx(coord.db, id, body.outcome, now);
    return { ok: true, row: reread(coord, id), moves };
  };

  const reread = (coord: CoordStore, id: number): RequestRow => {
    const row = requestById(coord.db, id);
    if (row === 'absent') throw new Error(`request ${id} not read back after its move`);
    return row;
  };

  // ── decline (RD8, RD9) ─────────────────────────────────────────────────────────────────────────────────────────────
  app.post('/api/requests/:id/decline', async (req, reply) => {
    if (!deps.requireMailToken(req, reply, 'POST /api/requests/:id/decline')) return reply;
    const g = gate(req, reply);
    if (g === null) return reply;
    const parsed = declineBodyOf(g.raw);
    if (!parsed.ok) return refuseRoute(reply, parsed.word, { detail: parsed.detail });
    if (!(await deps.requireAttribution(reply, g.byId, g.byUuid, 'byUuid'))) return reply;
    const now = deps.now();
    return answer(reply, g.coord, 'decline', g.id, () => {
      const o = measured(() => ownedBy(g.coord, g.id, g.byId, g.byUuid));
      if (!o.ok) return o.answer;
      return declineInTx(g.coord, g.id, g.byId, parsed.body, now);
    });
  });

  const declineInTx = (coord: CoordStore, id: number, by: string, body: DeclineBody, now: number): TxAnswer => {
    const m = ownerMove(coord, { id, move: 'decline', actorId: by, at: now, expectRevision: body.revision, reason: body.reason,
      promiseAt: null, set: {} });
    if (!m.ok) return m.answer;
    const news = declineNewsOf(body);
    if (news !== null) stampRequestNewsInTx(coord.db, id, news, now);
    return { ok: true, row: reread(coord, id), moves: [m.move] };
  };

  // ── blocked (RD10, RD11) ───────────────────────────────────────────────────────────────────────────────────────────
  app.post('/api/requests/:id/blocked', async (req, reply) => {
    if (!deps.requireMailToken(req, reply, 'POST /api/requests/:id/blocked')) return reply;
    const g = gate(req, reply);
    if (g === null) return reply;
    const parsed = blockedBodyOf(g.raw);
    if (!parsed.ok) return refuseRoute(reply, parsed.word, { detail: parsed.detail });
    if (!(await deps.requireAttribution(reply, g.byId, g.byUuid, 'byUuid'))) return reply;
    const now = deps.now();
    return answer(reply, g.coord, 'blocked', g.id, () => {
      const o = measured(() => ownedBy(g.coord, g.id, g.byId, g.byUuid));
      if (!o.ok) return o.answer;
      return blockedInTx(g.coord, g.id, g.byId, o.owner, parsed.dependsOn, now);
    });
  });

  /** The dependency must name a row the store holds (`reference-unknown`), and must not close a cycle (`dependency-cycle`); both
   *  are read inside the move's transaction, under `BEGIN IMMEDIATE`, so two racing blocks cannot both pass (RD11). A dependency
   *  that has already ended is accepted (RD10). */
  const blockedInTx = (coord: CoordStore, id: number, by: string, owner: string, dependsOn: DependsOn, now: number): TxAnswer => {
    const node = dependsOnNode(dependsOn);
    const known = measured(() => (dependsOn.kind === 'request'
      ? requestById(coord.db, dependsOn.id) !== 'absent' : coord.programmeLifecycleRow(dependsOn.slug) !== null));
    if (!known) return { ok: false, word: 'reference-unknown', extra: { detail: `${node} names no request or programme` } };
    const cycle = dependencyCycle(measured(() => dependencyEdges(coord.db)), id, owner, node);
    // The answer names no path: a cycle can run through other programmes' requests, and a door never says what another programme
    // holds (H23), so the caller learns only that its dependency would close one (slug `cycle-answer-names-no-path`).
    if (cycle.kind === 'cycle') return { ok: false, word: 'dependency-cycle', extra: { detail: 'the dependency would close a cycle' } };
    const m = ownerMove(coord, { id, move: 'block', actorId: by, at: now, expectRevision: null, reason: null, promiseAt: null,
      set: { dependsOn: node } });
    if (!m.ok) return m.answer;
    return { ok: true, row: reread(coord, id), moves: [m.move] };
  };

  // ── failed ─────────────────────────────────────────────────────────────────────────────────────────────────────────
  app.post('/api/requests/:id/failed', async (req, reply) => {
    if (!deps.requireMailToken(req, reply, 'POST /api/requests/:id/failed')) return reply;
    const g = gate(req, reply);
    if (g === null) return reply;
    const parsed = failedBodyOf(g.raw);
    if (!parsed.ok) return refuseRoute(reply, parsed.word, { detail: parsed.detail });
    if (!(await deps.requireAttribution(reply, g.byId, g.byUuid, 'byUuid'))) return reply;
    const now = deps.now();
    return answer(reply, g.coord, 'failed', g.id, () => {
      const o = measured(() => ownedBy(g.coord, g.id, g.byId, g.byUuid));
      if (!o.ok) return o.answer;
      const m = ownerMove(g.coord, { id: g.id, move: 'fail', actorId: g.byId, at: now, expectRevision: null, reason: null,
        promiseAt: null, set: { closeNote: parsed.note } });
      if (!m.ok) return m.answer;
      return { ok: true, row: reread(g.coord, g.id), moves: [m.move] };
    });
  });

}
