// The name pool's two Overlord doors (delegated rulings design 2026-12-02 sections 4.2 and 6.1; plan
// `docs/superpowers/plans/2026-12-04-dr-name-pool.md` Task 5). Ring L4, context C6: two box-token machine lanes, each behind the
// Overlord gate: `GET /api/overlord/name-pool/:askId` (the name pool read: one open ask's character, theme, the most names to
// send and every name the character's pool has held) and `POST /api/overlord/name-pool` (the name pool door: one batch of
// names for an open ask). The file is its own because each box-token Overlord door's routes file is a census lane source of
// its own (C15).
//
// THE FORM (`overlord-gate-census.test.ts`), as the inbox doors': each registration's `onRequest` checks the box token and
// nothing else; the handler parses `byId` and `byUuid`, asks the ONE gate with its own row's key and returns on `refused`, and
// only then touches a store. Both rows are `others: 'refuse'` and `write: true`, so a caller that is not the designated session
// is refused `not-the-overlord` at step 1, and the fence, the witness and the counter run on both: the read serves names, so it
// is fenced as the inbox's reads are. The door's row is `act: null` (section 6.1): a batch of names is no act kind, so step 10
// is skipped for it, and the rung `off` still refuses it at step 4.
//
// The handlers read facts and ask deciders (`face/namePool.ts`, L1); they decide nothing. The door writes through the pool's
// one writer (`CoordStore.writeNamePool`, `store-batch`), whose transaction stores the rows and closes the ask together (C12).
// Its answer is counts only, and nothing here logs a name.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { refuseRoute } from '../refuse.js';
import { NAME_POOL_BATCH, NAME_POOL_THEME, type NamePoolAnswer, type NamePoolAsk } from '../../../shared/namePool.js';
import { parseMessageId } from '../../../shared/overlordInbox.js';
import { MAIL_TOKEN_HEADER, checkMailToken, type BoxTokenHolder } from './token.js';
import type { overlordGateRun } from './overlordGateRun.js';
import { TOKEN_DETAIL, callerOf, overlordRow } from './overlordInboxRoutes.js';
import type { ReadComposed, runOverlordRead } from './overlordRead.js';
import type { CoordStore } from './store.js';
import { namePoolArrival, namePoolBody, type BuiltInNames, type NamePoolArrivalFacts, type PoolListRead } from '../face/namePool.js';

export interface OverlordNamePoolRoutesDeps {
  /** The box token, read at request time as every lane reads it; null is a server never given one (refuses every call). */
  readonly mailToken: () => string | BoxTokenHolder | null;
  /** The Overlord gate's runner (`overlordGateRun`, built once in `server.ts`). */
  readonly gate: ReturnType<typeof overlordGateRun>;
  /** The one read runner (`runOverlordRead`, built once in `server.ts`). */
  readonly readRunner: ReturnType<typeof runOverlordRead>;
  /** The pool's reads and its one writer, or undefined on a server with no coordination store. */
  readonly reads: Pick<CoordStore, 'namePoolAsk' | 'namePoolHeld' | 'namePoolLastAnswer' | 'writeNamePool'> | undefined;
  /** The private-name list as `readPrivateNameList` answers it. */
  readonly list: () => PoolListRead;
  /** The built-in private names (`PRIVATE_NAMES`). */
  readonly builtIn: BuiltInNames;
  readonly now: () => number;
}

const NO_COORD = 'no coordination store';
const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export function registerOverlordNamePoolRoutes(app: FastifyInstance, deps: OverlordNamePoolRoutesDeps): void {
  /**
   * `GET /api/overlord/name-pool/:askId?byId&byUuid`: one open ask's content, served only to the designated session that holds
   * the live key. The id is parsed AFTER the gate. An id that names no ask, or one already answered or ended, is 409
   * `not-asked`. The names the pool has held are the Overlord's own earlier batches, never text the operator typed.
   */
  app.get('/api/overlord/name-pool/:askId', {
    config: { rateLimit: { max: 1200, timeWindow: '1 minute' } },
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'GET /api/overlord/name-pool/:askId');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const c = callerOf(req.query);
    if (!c.ok) return refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' });
    const g = await deps.gate(req, reply, 'name-pool-read', { sessionId: c.id, uuid: c.uuid, uuidField: 'byUuid' });
    if (g.kind === 'refused') return reply;
    if (g.kind !== 'pass') return refuseRoute(reply, 'unavailable', { detail: 'the gate did not pass the call' });
    const id = parseMessageId((req.params as { askId?: unknown }).askId);
    if (!id.ok) return refuseRoute(reply, 'bad-request', { detail: id.detail });
    const scope = `ask:${id.id}`;
    return deps.readRunner(req, reply, {
      door: 'name-pool-read', pass: g, row: overlordRow('name-pool-read'),
      compose: (): ReadComposed => {
        const reads = deps.reads;
        if (reads === undefined) return { kind: 'refuse', word: 'unmeasured', detail: NO_COORD, scope, outcome: 'unmeasured' };
        let body: NamePoolAsk;
        try {
          const ask = reads.namePoolAsk(id.id);
          if (ask === null || ask.endedAt !== null) {
            return { kind: 'refuse', word: 'not-asked', detail: 'no open name pool ask has this id', scope, outcome: 'absent' };
          }
          body = {
            askId: ask.askId, character: ask.character, theme: NAME_POOL_THEME[ask.character], most: NAME_POOL_BATCH,
            held: reads.namePoolHeld(ask.character).map((r) => r.joined),
          };
        } catch {
          return { kind: 'refuse', word: 'unmeasured', detail: 'the name pool could not be read', scope, outcome: 'unmeasured' };
        }
        return { kind: 'rows', body: { ok: true, ...body }, scope, count: 1 };
      },
    });
  });

  /**
   * `POST /api/overlord/name-pool { byId, byUuid, askId, character, names }`: one batch for an open ask. The token, the body's
   * caller pair, THE GATE with the fence and the witness; then the body's shape (`namePoolBody`), the facts, and
   * `namePoolArrival`: no such open ask of that character is 409 `not-asked`, more names than an ask allows 429 `too-many`, a
   * second batch within the character's hour 429 `pool-ceiling`. Otherwise one transaction stores the names that passed every
   * check and closes the ask with its counts. The answer is `{ ok, stored, dropped }`: counts only.
   */
  app.post('/api/overlord/name-pool', {
    config: { rateLimit: { max: 1200, timeWindow: '1 minute' } },
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/overlord/name-pool');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const c = callerOf(req.body);
    if (!c.ok) return refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' });
    const g = await deps.gate(req, reply, 'name-pool', { sessionId: c.id, uuid: c.uuid, uuidField: 'byUuid' });
    if (g.kind === 'refused' || g.kind === 'replay') return reply;
    if (g.kind !== 'pass') return refuseRoute(reply, 'unavailable', { detail: 'the gate did not pass the call' });
    const b = namePoolBody(req.body);
    if (b.kind === 'refused') return refuseRoute(reply, 'bad-request', { detail: 'askId, character and names' });
    const reads = deps.reads;
    if (reads === undefined) return refuseRoute(reply, 'unavailable', { detail: NO_COORD });
    const now = deps.now();
    let facts: NamePoolArrivalFacts;
    try {
      facts = {
        ask: reads.namePoolAsk(b.askId), lastAnsweredAt: reads.namePoolLastAnswer(b.character),
        held: new Set(reads.namePoolHeld(b.character).map((r) => r.folded)), list: deps.list(), builtIn: deps.builtIn, now,
      };
    } catch {
      return refuseRoute(reply, 'unmeasured', { detail: 'the name pool could not be read' });
    }
    const arrival = namePoolArrival(b, facts);
    if (arrival.kind === 'refused') return refuseRoute(reply, arrival.error);
    let written: ReturnType<CoordStore['writeNamePool']>;
    try {
      written = reads.writeNamePool({
        op: 'store-batch', askId: arrival.askId, character: arrival.character, generation: arrival.generation, rows: arrival.rows,
        dropped: arrival.dropped, why: arrival.why, at: now,
      });
    } catch (err) {
      console.warn(`ccrc-server: the name pool door's write failed: ${errText(err)}`);
      return refuseRoute(reply, 'write-failed', { detail: 'the batch could not be stored' });
    }
    // The ask closed between the read and the write (another batch won): the same answer as no open ask.
    if (!written.ok) return refuseRoute(reply, 'not-asked');
    const answer: NamePoolAnswer = { stored: arrival.rows.length, dropped: arrival.dropped };
    return { ok: true, ...answer };
  });
}
