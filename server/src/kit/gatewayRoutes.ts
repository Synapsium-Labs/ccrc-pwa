// L4 delivery, context C12 (Kit): the credential gateway's two doors (Kit W4, Task 5; spec 2026-11-27 §5).
//
//   POST /api/gateway/tools   body { byId, byUuid? }                           the tools of the services the launch's kit names
//   POST /api/gateway/call    body { byId, byUuid?, service, tool, input }      one tool call, answered through the service
//
// A LAUNCH CREDENTIAL IS ATTRIBUTION AND AN ACCIDENT GUARD ON ONE UNIX USER, NOT A WALL: any process of that user can read
// another's files and environment, so it is no wall against a session that goes looking. It makes a cross-session use impossible
// by accident, ties every gateway call to one launch rather than to a name any session can type, and is the shape the enterprise
// edition's per-user isolation makes a real boundary.
//
// THE BOX TOKEN FIRST. Each door's own `onRequest` checks the box token (`checkMailToken`) and refuses anything but `ok` with
// `unauthenticated`, before the body is read: a tokenless call is answered before Fastify parses a byte of it. The credential
// rides its own header (`LAUNCH_CREDENTIAL_HEADER`), never the body or the query.
//
// WHO CALLS. A body with `byUuid` is a fleet launch, attributed by the registry as the Linear proxy's routes attribute; a body
// whose `byId` is a hand run's id (`hand-<12 hex>`) with no `byUuid` is a hand launch (`ccrc run`), which the registry does not
// know and which its credential alone vouches for (`gatewayCallerOf`).
//
// MEASURED AT EVERY CALL. The attribution, the launch record and (for a fleet launch) the pin are read fresh through FleetIO at
// each call (`gatewayReads.ts`), never cached, so a relaunch's new record stops the old credential at once and a link that is down
// reads as unmeasured, never as a pass.
//
// DECIDE IN L1, ACT HERE. The verdict (`gatewayCallVerdict`, `gatewayToolsVerdict`), the budget kept only on a pass
// (`budgetAfter`) and the input's mapping onto the proxy's request (`gatewayLinearParts`) are `gatewayVerdict.ts`'s. A pass in
// live is answered by the Linear proxy's in-process entry (`linear/proxyRoutes.ts#linearProxyAnswer`), the one owner of the key,
// the buckets, the policy point and the journal; this file holds no Linear client and no key. Shadow answers `gateway-shadow`
// with the word live would have reached before its budget, which shadow neither checks nor spends, and calls nothing. Both doors
// are POSTs, so the one answer hook masks every answer.
//
// THE RECORD. Every call verdict, in either lane, is kept in one in-memory ring (`GatewayShadowRing`, the last 200, with each
// lane's counts since the record began: its first call or first read), which `GET /api/kit` answers as `gateway`. A live call
// that passed is recorded by the service's answer (`gatewayAnswerOutcome`). A row names the launch, the service and tool (only
// when the gateway offers them), the lane and the outcome word: never the credential, its digest or the input. A restart
// empties it.
//
// THE CREDENTIAL. Its value is hashed (sha256) and compared to the record's digest by `timingSafeEqual`, and then dropped: it is
// never in a refusal detail, a log line, the ring or the journal (`gateway-routes.test.ts` holds that across every outcome).
import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { GATEWAY_SERVICES, GATEWAY_TOOLS, LAUNCH_CREDENTIAL_HEADER } from '../../../shared/gateway.js';
import type { GatewayRecordRow, GatewayRecordView } from '../../../shared/kit.js';
import type { AttributionRead } from '../coord/openRun.js';
import { MAIL_TOKEN_HEADER, checkMailToken, type BoxTokenHolder } from '../coord/token.js';
import type { FleetIO } from '../io.js';
import type { LinearProxyAnswer, LinearProxyAsk } from '../linear/proxyRoutes.js';
import { refuseRateLimited, refuseRoute } from '../refuse.js';
import { emptyBudgetState, type BudgetState } from './gatewayBudget.js';
import { readLaunchRecord, readPinFresh } from './gatewayReads.js';
import {
  gatewayAnswerOutcome, gatewayCallBodyOf, gatewayCallVerdict, gatewayCallerOf, gatewayLinearParts, gatewayToolsVerdict,
  type GatewayCaller, type GatewayLaunchFacts,
} from './gatewayVerdict.js';

/** The doors' route keys, as the token check counts a retired token against them. */
export const GATEWAY_DOOR_ROUTES = { tools: 'POST /api/gateway/tools', call: 'POST /api/gateway/call' } as const;
/** The outer limiter's bound: it protects the server from a token holder's flood of calls that the gateway's own budget, which
 *  charges only a call the gateway passes (on its own verdict, before the Linear entry answers), does not count. The Linear proxy's figure. */
export const GATEWAY_RATE_LIMIT = { max: 1200, timeWindow: '1 minute' } as const;
/** How many verdicts the record keeps (open choice 6). */
export const GATEWAY_RECORD_SIZE = 200;

export interface GatewayDeps {
  /** The box token (`coord/token.ts`), read at request time as every lane reads it; null refuses every call. */
  mailToken: () => string | BoxTokenHolder | null;
  /** The box-token lanes' sender check, `attributionVerdict` over the registry, field `byUuid`. */
  attribute: (id: string, uuid: string) => Promise<AttributionRead>;
  /** The fleet box's reads (the launch record, the pin) and where its registry is. */
  io: Pick<FleetIO, 'readFileMeasured'>;
  registryDir: string;
  /** The Shadow lanes row `kit-gateway`, read at each call: live only on its exact `live` (`laneArmRowViewOf`). */
  lane: () => 'live' | 'shadow';
  /** The Linear proxy's in-process entry (`linearProxyAnswer`) over the server's one set of Linear deps. */
  linear: (ask: LinearProxyAsk) => Promise<LinearProxyAnswer>;
  /** The clock the budget and the record read (epoch milliseconds). */
  now: () => number;
}

/** The gateway's in-memory record (open choice 6): the newest verdicts and each lane's count of each outcome since it began. The
 *  lanes are counted apart (review 4650 m2), so a flip never mixes shadow's would-pass with live's passed. */
export class GatewayShadowRing {
  private readonly rows: GatewayRecordRow[] = [];
  private readonly counts = { live: new Map<string, number>(), shadow: new Map<string, number>() };
  private began: number | null = null;
  /** `clock` is read once, at the first record or view, never when the ring is made: a server is built before every rig hands it
   *  a clock, and registration reads none (as every other route's clock). */
  constructor(private readonly clock: () => number, private readonly size: number = GATEWAY_RECORD_SIZE) {}

  private since(): number {
    if (this.began === null) this.began = this.clock();
    return this.began;
  }

  record(row: GatewayRecordRow): void {
    this.since();
    this.rows.unshift(row);
    if (this.rows.length > this.size) this.rows.length = this.size;
    const lane = this.counts[row.lane];
    lane.set(row.outcome, (lane.get(row.outcome) ?? 0) + 1);
  }

  view(): GatewayRecordView {
    const counts = { live: Object.fromEntries(this.counts.live), shadow: Object.fromEntries(this.counts.shadow) };
    return { counts, last: this.rows.map((r) => ({ ...r, launch: { ...r.launch } })), since: this.since() };
  }
}

/** The refusal a token verdict other than `ok` answers. */
const TOKEN_DETAIL: Readonly<Record<'legacy' | 'bad' | 'unconfigured', string>> = {
  legacy: `no box token presented: the gateway takes the box token (${MAIL_TOKEN_HEADER})`,
  bad: 'wrong box token',
  unconfigured: 'no box token is configured on this server: the gateway fails shut',
};

/** The credential's digest and the comparison the verdict is handed: sha256 hex, and `timingSafeEqual` over equal-length bytes
 *  (unequal lengths are not the same, and say only that). */
const digestOf = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');
const same = (a: string, b: string): boolean => {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
};

/** The credential the request presented: its header's value, or null (none, or empty). Node joins a custom header sent twice into
 *  one value (`, ` over a socket, measured; `,` through Fastify's inject), so a doubled header is a value no record matches: it
 *  is refused `launch-credential-mismatch`, fail-closed (`gateway-routes.test.ts`, the doubled-header case). */
const presentedOf = (req: FastifyRequest): string | null => {
  const v = req.headers[LAUNCH_CREDENTIAL_HEADER];
  return typeof v === 'string' && v !== '' ? v : null;
};

/** A name the record may keep: only one the gateway offers, never the caller's free text. */
const offered = (service: string, tool: string): { service: string; tool: string } => ({
  service: Object.hasOwn(GATEWAY_SERVICES, service) ? service : '',
  tool: GATEWAY_TOOLS.some((t) => t.service === service && t.name === tool) ? tool : '',
});

export function registerGatewayRoutes(app: FastifyInstance, deps: GatewayDeps): { ring: GatewayShadowRing } {
  // One budget state and one record per server, held here between calls.
  let budget: BudgetState = emptyBudgetState();
  const ring = new GatewayShadowRing(deps.now);

  /** Each door's options: the outer limiter, Fastify's body refusals in ccrc's words, and the token check on `onRequest`. The
   *  verdict is computed in the registration itself, which names its route, so the census reads each door as a box-token lane. */
  const opts = (verdictOf: (req: FastifyRequest) => ReturnType<typeof checkMailToken>) => ({
    config: { rateLimit: GATEWAY_RATE_LIMIT },
    errorHandler: (err: FastifyError, _req: FastifyRequest, reply: FastifyReply) => {
      const status = err.statusCode ?? 500;
      if (status === 429) return refuseRateLimited(reply);
      if (status === 413) return refuseRoute(reply, 'too-large');
      if (status === 415) return refuseRoute(reply, 'unsupported-type');
      if (status === 400) return refuseRoute(reply, 'bad-request', { detail: 'body' });
      return refuseRoute(reply, 'internal');
    },
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = verdictOf(req);
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  });

  /** The launch's facts, each measured now: the attribution (a fleet launch's), the record and the pin (a fleet launch's). */
  const launchFacts = async (caller: GatewayCaller, presented: string | null): Promise<GatewayLaunchFacts> => {
    if (caller.kind === 'hand') {
      return { launch: { kind: 'hand', id: caller.id }, presented, record: await readLaunchRecord(deps.io, deps.registryDir, caller), pin: null };
    }
    const [attribution, record, pin] = await Promise.all([
      deps.attribute(caller.id, caller.uuid),
      readLaunchRecord(deps.io, deps.registryDir, { kind: 'fleet', id: caller.id }),
      readPinFresh(deps.io, deps.registryDir, caller.id),
    ]);
    return { launch: { kind: 'fleet', id: caller.id, attribution }, presented, record, pin };
  };

  /** The attribution's own detail beside its word, when the launch's identity is what was refused. */
  const identityDetail = (f: GatewayLaunchFacts): Record<string, unknown> =>
    (f.launch.kind === 'fleet' && !f.launch.attribution.ok ? { detail: f.launch.attribution.detail } : {});

  app.post('/api/gateway/tools', opts((req) => checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], GATEWAY_DOOR_ROUTES.tools)), async (req, reply) => {
    reply.header('cache-control', 'no-store');
    const who = gatewayCallerOf(req.body);
    if (!who.ok) return refuseRoute(reply, 'bad-request', { detail: who.field });
    const f = await launchFacts(who.caller, presentedOf(req));
    const v = gatewayToolsVerdict(f, digestOf, same);
    if (v.kind === 'refused') return refuseRoute(reply, v.word, identityDetail(f));
    return { ok: true, tools: v.tools };
  });

  app.post('/api/gateway/call', opts((req) => checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], GATEWAY_DOOR_ROUTES.call)), async (req, reply) => {
    reply.header('cache-control', 'no-store');
    const parsed = gatewayCallBodyOf(req.body);
    if (!parsed.ok) return refuseRoute(reply, 'bad-request', { detail: parsed.field });
    const { caller, service, tool, input } = parsed.call;
    const launch = await launchFacts(caller, presentedOf(req));
    const lane = deps.lane();
    const now = deps.now();
    const decided = gatewayCallVerdict({ ...launch, service, tool, lane }, budget, now, digestOf, same);
    budget = decided.budget;
    const v = decided.verdict;
    const record = (outcome: string): void => ring.record({ at: now, launch: { kind: caller.kind, id: caller.id }, ...offered(service, tool), lane, outcome });

    if (v.kind === 'shadow') { record(v.would); return refuseRoute(reply, 'gateway-shadow', { would: v.would }); }
    if (v.kind === 'refused') {
      record(v.word);
      if (v.retryAfterS !== undefined) reply.header('retry-after', String(v.retryAfterS));
      return refuseRoute(reply, v.word, identityDetail(launch));
    }
    // A pass is recorded by what the service answered, never before it (review 4650 m1): `pass` only on its ok, else its own word.
    const parts = gatewayLinearParts(v.tool.verb, input);
    let answer: LinearProxyAnswer;
    try {
      answer = await deps.linear({ verb: v.tool.verb, who: { id: caller.id, uuid: caller.kind === 'fleet' ? caller.uuid : null }, ...parts });
    } catch {
      record('internal');
      console.warn('ccrc-server: gateway: the Linear proxy entry failed on a call that passed the gateway');
      return refuseRoute(reply, 'internal');
    }
    record(gatewayAnswerOutcome(answer.status, answer.payload));
    for (const [name, value] of Object.entries(answer.headers)) reply.header(name, value);
    return reply.code(answer.status).send(answer.payload);
  });

  return { ring };
}
