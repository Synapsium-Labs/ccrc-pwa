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
//
// A PASSTHROUGH SERVICE (Kit W5, Task 7: a remote OAuth MCP service the console signed in to, Atlassian first). Its facts are the
// one sign-in composition's (`oauthSession.ts`, handed in as `passthrough.session`; none on a server without a coordination
// store, which reads as unmeasured): the sign-in from the store's view and the stored catalog, read at each call. Its live or
// shadow is its row's own Shadow lanes row (`kit-gateway-oauth`), never `kit-gateway`, and a row that cannot be read is shadow.
// - The tools door offers each named service's catalog (a hand launch only its read tools); in live a catalog older than 10
//   minutes is due (`passthroughCatalogDue`), and the door asks the composition's live fetch (`liveCatalog`, final review I2):
//   a held catalog is answered at once and refreshed behind the answer, never awaited; with none held the door waits for the
//   fetch, which the composition's one answer budget bounds. At most one fetch runs per service, none is started within a minute
//   of a failed one, and a failure is kept in the record as `catalog:<word>` by the door that started it. In shadow it never
//   fetches. A service whose sign-in or catalog cannot be read (or that holds no catalog) never takes the other services' tools
//   away: the measured tools are answered, and the service is named in an additive `unmeasured: [{ service, word }]`, absent
//   when empty (the controller's ruling; a call to it gets its own word). The named services are measured side by side, so
//   the door's answer waits for one budget at most.
// - A live pass masks every key and string leaf of the input with the server's one answer masker, the answer hook's
//   (`passthrough.mask`: registered values and shapes), and then the egress profile (`gatewayPassthroughInput` owns the
//   composition), and makes the composition's one call
//   (`callTool`), which owns the one retry after a refused token (`oauthSession.ts#withAccess`, shared with the catalog fetch):
//   a second 401 is `service-sign-in-expired`. The answer is `{ ok: true, mcp: { content, isError, structuredContent? } }`, a
//   POST's, so the one answer hook masks it as it masks Linear's; a failure's detail is masked by the egress profile before it is
//   answered (`passthroughRefusal`).
// - Its record is the passthrough row's own ring (`oauthRing`), kept apart from Linear's so a flip of one row never mixes into
//   the other's counts. A row keeps the outcome word (`pass`, `tool-error` for a tool's own error, a refusal word, or a failed
//   catalog fetch's `catalog:<word>`), the service and the tool (only one its catalog holds): never the input, the content or a
//   detail.
import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  GATEWAY_SERVICES, GATEWAY_TOOLS, LAUNCH_CREDENTIAL_HEADER, passthroughRowOf, type GatewayWord, type PassthroughGatewayTool, type PassthroughRow,
} from '../../../shared/gateway.js';
import { CATALOG_OUTCOME_PREFIX, TOOL_ERROR_OUTCOME, type GatewayRecordRow, type GatewayRecordView } from '../../../shared/kit.js';
import type { AttributionRead } from '../coord/openRun.js';
import { MAIL_TOKEN_HEADER, checkMailToken, type BoxTokenHolder } from '../coord/token.js';
import type { FleetIO } from '../io.js';
import type { LinearProxyAnswer, LinearProxyAsk } from '../linear/proxyRoutes.js';
import { refuseRateLimited, refuseRoute } from '../refuse.js';
import { emptyBudgetState, type BudgetState } from './gatewayBudget.js';
import { readLaunchRecord, readPinFresh } from './gatewayReads.js';
import {
  gatewayAnswerOutcome, gatewayCallBodyOf, gatewayCallVerdict, gatewayCallerOf, gatewayLinearParts, gatewayPassthroughInput,
  gatewayToolsServices, gatewayToolsVerdict, passthroughCatalogAwaited, passthroughCatalogDue, passthroughRefusal, passthroughSignInOf,
  type GatewayCaller, type GatewayLaunchFacts, type Measured, type PassthroughToolsFacts,
} from './gatewayVerdict.js';
import type { LiveCatalogFetch, OAuthSession } from './oauthSession.js';
import type { RemoteMcpResult } from './mcpRemote.js';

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
  /** The passthrough services (Kit W5): the one sign-in composition (`server.ts`'s `kitOAuth`), or undefined when the server has
   *  none (every passthrough call then reads its sign-in and catalog as unmeasured), and a passthrough row's own Shadow lanes row,
   *  read at each call: live only on its exact `live`. Absent: every passthrough service is unmeasured, in shadow. `mask` is the
   *  server's one egress masker (`SecretMasker.maskText`: the operator's registered values and the credential shapes), the one the
   *  answer hook masks with; a live call's input goes through it and then the egress profile, keys and leaves, before it leaves
   *  the server (review 4749 F3; `gatewayVerdict.ts#gatewayPassthroughInput` composes the two). */
  passthrough?: {
    session: () => GatewayPassthroughPort | undefined; lane: (lane: PassthroughRow['lane']) => 'live' | 'shadow'; mask: (text: string) => string;
  };
}

/** What the doors use of the sign-in composition, declared here by its consumer: whether it serves a service, the store's view
 *  and catalog, the live catalog fetch and the tool call (each through the held access, with the composition's one retry after a
 *  refused token, within its one answer budget). The failure contract is the composition's: `view` and `catalog` answer
 *  unmeasured rather than throw; `liveCatalog`'s `done` never rejects and answers a word; `callTool` answers a word and, where the
 *  adapter gave one, a detail (which can carry remote text). A throw from a read or from asking for a fetch is read as
 *  unmeasured (the stored catalog stands); a throw from a call is answered `internal`. */
export type GatewayPassthroughPort = Pick<OAuthSession, 'has' | 'view' | 'catalog' | 'liveCatalog' | 'callTool'>;
type PtService = PassthroughGatewayTool['service'];
/** A passthrough service's facts as the doors read them now: the verdict's two, and when the stored catalog was fetched. */
type PtFacts = { signIn: Measured<'signed-in' | 'expired'>; catalog: Measured<readonly PassthroughGatewayTool[]>; at: number | null };
const NO_SESSION: PtFacts = {
  signIn: { kind: 'unmeasured', detail: 'this server holds no sign-in composition' },
  catalog: { kind: 'unmeasured', detail: 'this server holds no sign-in composition' }, at: null,
};
const READ_THREW: PtFacts = {
  signIn: { kind: 'unmeasured', detail: 'the sign-in read failed' }, catalog: { kind: 'unmeasured', detail: 'the sign-in read failed' }, at: null,
};

/** The gateway's in-memory record (open choice 6): the newest verdicts and each lane's count of each outcome since it began. The
 *  lanes are counted apart (review 4650 m2), so a flip never mixes shadow's would-pass with live's passed. */
export class GatewayShadowRing {
  private readonly rows: GatewayRecordRow[] = [];
  private readonly counts = { live: new Map<string, number>(), shadow: new Map<string, number>() };
  private began: number | null = null;
  /** Per service, the failed word of its last live catalog fetch and when it was asked (`noteCatalog`). */
  private readonly catalogFailed = new Map<string, { word: string; at: number }>();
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

  /** The last live catalog fetch of a service ended (review 4749 F9b): its word and when it was asked when it failed, or null
   *  when it succeeded, which forgets an earlier failure. Only the passthrough ring is told. */
  noteCatalog(service: string, failed: { word: string; at: number } | null): void {
    if (failed === null) this.catalogFailed.delete(service);
    else this.catalogFailed.set(service, { ...failed });
  }

  view(): GatewayRecordView {
    const counts = { live: Object.fromEntries(this.counts.live), shadow: Object.fromEntries(this.counts.shadow) };
    const base = { counts, last: this.rows.map((r) => ({ ...r, launch: { ...r.launch } })), since: this.since() };
    if (this.catalogFailed.size === 0) return base;
    return { ...base, catalogFailed: Object.fromEntries([...this.catalogFailed].map(([s, f]) => [s, { ...f }])) };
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

/** A name the record may keep: only one the gateway offers (a passthrough tool only when the service's catalog holds it), never
 *  the caller's free text. */
const offered = (service: string, tool: string, catalog?: Measured<readonly PassthroughGatewayTool[]>): { service: string; tool: string } => ({
  service: Object.hasOwn(GATEWAY_SERVICES, service) ? service : '',
  tool: GATEWAY_TOOLS.some((t) => t.service === service && t.name === tool)
    || (catalog?.kind === 'read' && catalog.value.some((t) => t.service === service && t.name === tool)) ? tool : '',
});

export function registerGatewayRoutes(app: FastifyInstance, deps: GatewayDeps): { ring: GatewayShadowRing; oauthRing: GatewayShadowRing } {
  // One budget state and one record per Shadow lanes row per server, held here between calls: `ring` is `kit-gateway`'s (Linear,
  // and a call naming no service the gateway offers), `oauthRing` is `kit-gateway-oauth`'s (the passthrough services).
  let budget: BudgetState = emptyBudgetState();
  const ring = new GatewayShadowRing(deps.now);
  const oauthRing = new GatewayShadowRing(deps.now);

  /** A passthrough row's lane, read now: live only on its row's exact `live`; no wiring is shadow. */
  const passthroughLane = (row: PassthroughRow): 'live' | 'shadow' => (deps.passthrough?.lane(row.lane) === 'live' ? 'live' : 'shadow');
  /** The composition when it serves the service, else undefined. */
  const portFor = (service: PtService): GatewayPassthroughPort | undefined => {
    const port = deps.passthrough?.session();
    return port !== undefined && port.has(service) ? port : undefined;
  };
  /** A passthrough service's facts, each read now from the store: every distinction the reads made is kept. Both doors read them
   *  here, so a read that throws is answered the same at each: unmeasured, with one console line that names no value. */
  const passthroughFacts = (port: GatewayPassthroughPort | undefined, service: PtService): PtFacts => {
    if (port === undefined) return NO_SESSION;
    try {
      const c = port.catalog(service);
      return {
        signIn: passthroughSignInOf(port.view(service)),
        catalog: c.kind === 'read' ? { kind: 'read', value: c.tools } : c.kind === 'absent' ? { kind: 'absent' } : { kind: 'unmeasured', detail: c.detail },
        at: c.kind === 'read' ? c.at : null,
      };
    } catch {
      console.warn(`ccrc-server: gateway: the ${service} sign-in read failed with a throw`);
      return READ_THREW;
    }
  };

  /** One live passthrough call: the input masked (keys and leaves, by the server's one answer masker and then the egress
   *  profile), then the composition's one
   *  call (which owns the one retry after a refused token). A word on failure, its detail masked. */
  const passThrough = async (port: GatewayPassthroughPort, tool: PassthroughGatewayTool, input: Record<string, unknown>, now: number,
    mask: (text: string) => string):
    Promise<{ ok: true; result: RemoteMcpResult } | { ok: false; word: GatewayWord | 'bad-request'; detail?: string }> => {
    const masked = gatewayPassthroughInput(input, mask);
    if (!masked.ok) return { ok: false, word: 'bad-request', detail: 'input' };
    const called = await port.callTool(tool.service, tool.remoteName, masked.input, now);
    if (called.ok) return called;
    return { ok: false, ...passthroughRefusal(called.word, called.detail) };
  };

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
    const named = gatewayToolsServices(f, digestOf, same);
    if (named.kind === 'refused') return refuseRoute(reply, named.word, identityDetail(f));
    const now = deps.now();
    const launch = { kind: who.caller.kind, id: who.caller.id };
    /** One named passthrough service's facts, read now; in live a due catalog is fetched through the composition's live fetch,
     *  awaited only when none is held (and then within the composition's one budget). */
    const factsOf = async (pt: { service: PtService; row: PassthroughRow }): Promise<PtFacts> => {
      const port = portFor(pt.service);
      const got = passthroughFacts(port, pt.service);
      const lane = passthroughLane(pt.row);
      if (port === undefined || !passthroughCatalogDue(lane, got.signIn, got.at, now)) return got;
      let fetch: LiveCatalogFetch;
      try {
        fetch = port.liveCatalog(pt.service, now);
      } catch {
        console.warn('ccrc-server: gateway: a catalog fetch failed with a throw');
        return got;
      }
      if (fetch.kind === 'held') return got;
      // Kept under its own word (`catalog:<word>`), so a fetch's failure never counts as a call's outcome; recorded by the
      // request that started the fetch alone, when it ends, whether or not this answer waited for it.
      // The service's last failed word is also kept apart (`catalogFailed` of the record's view, review 4749 F9b), so the Kit page's
      // line can say it beside the sign-in, and a fetch that succeeds forgets it.
      const ended = fetch.kind === 'joined' ? fetch.done : fetch.done.then((a) => {
        if (!a.ok) oauthRing.record({ at: now, launch, service: pt.service, tool: '', lane, outcome: `${CATALOG_OUTCOME_PREFIX}${a.word}` });
        oauthRing.noteCatalog(pt.service, a.ok ? null : { word: a.word, at: now });
        return a;
      });
      // A held catalog is answered as it stands, and the fetch goes on behind the answer.
      if (!passthroughCatalogAwaited(got.at)) { void ended.catch(() => undefined); return got; }
      try {
        await ended;
      } catch {
        console.warn('ccrc-server: gateway: a catalog fetch failed with a throw');
      }
      // The stored catalog, read again: the new one, or none after a fetch that failed.
      return passthroughFacts(port, pt.service);
    };
    const pts = named.services.map(passthroughRowOf).filter((pt): pt is NonNullable<typeof pt> => pt !== null);
    const measured = await Promise.all(pts.map(factsOf));
    const facts: { -readonly [S in PtService]?: { signIn: PtFacts['signIn']; catalog: PtFacts['catalog'] } } = {};
    for (const [i, pt] of pts.entries()) facts[pt.service] = { signIn: measured[i]!.signIn, catalog: measured[i]!.catalog };
    const v = gatewayToolsVerdict(f, digestOf, same, facts satisfies PassthroughToolsFacts);
    if (v.kind === 'refused') return refuseRoute(reply, v.word, identityDetail(f));
    // A passthrough service whose facts could not be read is named beside the measured tools, never in place of them (the
    // controller's ruling): absent when every named service was measured.
    return { ok: true, tools: v.tools, ...(v.unmeasured === undefined ? {} : { unmeasured: v.unmeasured }) };
  });

  app.post('/api/gateway/call', opts((req) => checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], GATEWAY_DOOR_ROUTES.call)), async (req, reply) => {
    reply.header('cache-control', 'no-store');
    const parsed = gatewayCallBodyOf(req.body);
    if (!parsed.ok) return refuseRoute(reply, 'bad-request', { detail: parsed.field });
    const { caller, service, tool, input } = parsed.call;
    const launch = await launchFacts(caller, presentedOf(req));
    // A passthrough service reads its own row's lane and its sign-in facts; Linear (and a service the gateway does not offer)
    // reads `kit-gateway` and nothing more, as before.
    const pt = passthroughRowOf(service);
    const port = pt === null ? undefined : portFor(pt.service);
    const ptFacts: PtFacts | null = pt === null ? null : passthroughFacts(port, pt.service);
    const lane = pt === null ? deps.lane() : passthroughLane(pt.row);
    const now = deps.now();
    const facts = ptFacts === null ? {} : { signIn: ptFacts.signIn, catalog: ptFacts.catalog };
    const decided = gatewayCallVerdict({ ...launch, service, tool, lane, ...facts }, budget, now, digestOf, same);
    budget = decided.budget;
    const v = decided.verdict;
    const into = pt === null ? ring : oauthRing;
    const record = (outcome: string): void =>
      into.record({ at: now, launch: { kind: caller.kind, id: caller.id }, ...offered(service, tool, ptFacts?.catalog), lane, outcome });

    if (v.kind === 'shadow') { record(v.would); return refuseRoute(reply, 'gateway-shadow', { would: v.would }); }
    if (v.kind === 'refused') {
      record(v.word);
      if (v.retryAfterS !== undefined) reply.header('retry-after', String(v.retryAfterS));
      return refuseRoute(reply, v.word, identityDetail(launch));
    }
    // A pass is recorded by what the service answered, never before it (review 4650 m1): `pass` only on its ok, else its own word.
    const passed = v.tool;
    if (passed.service !== 'linear') {
      // A port exists only through `deps.passthrough`, so its masker is there whenever a port is.
      const mask = deps.passthrough?.mask;
      if (port === undefined || mask === undefined) { record('service-unmeasured'); return refuseRoute(reply, 'service-unmeasured'); }
      let out: Awaited<ReturnType<typeof passThrough>>;
      try {
        out = await passThrough(port, passed, input, now, mask);
      } catch {
        record('internal');
        console.warn('ccrc-server: gateway: a passthrough call failed with a throw');
        return refuseRoute(reply, 'internal');
      }
      if (!out.ok) {
        record(out.word);
        return refuseRoute(reply, out.word, out.detail === undefined ? {} : { detail: out.detail });
      }
      const { content, isError, structuredContent } = out.result;
      // The service answered: `pass`, or `tool-error` when the tool reported its own error (a record word, not a refusal: the
      // caller's answer is the same either way, with the tool's error in `mcp.isError`).
      record(isError ? TOOL_ERROR_OUTCOME : 'pass');
      return { ok: true, mcp: { content, isError, ...(structuredContent === undefined ? {} : { structuredContent }) } };
    }
    const parts = gatewayLinearParts(passed.verb, input);
    let answer: LinearProxyAnswer;
    try {
      answer = await deps.linear({ verb: passed.verb, who: { id: caller.id, uuid: caller.kind === 'fleet' ? caller.uuid : null }, ...parts });
    } catch {
      record('internal');
      console.warn('ccrc-server: gateway: the Linear proxy entry failed on a call that passed the gateway');
      return refuseRoute(reply, 'internal');
    }
    record(gatewayAnswerOutcome(answer.status, answer.payload));
    for (const [name, value] of Object.entries(answer.headers)) reply.header(name, value);
    return reply.code(answer.status).send(answer.payload);
  });

  return { ring, oauthRing };
}
