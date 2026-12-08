// Programme limits (docs/superpowers/specs/2026-12-07-programme-limits-design.md §2.1, §2.6): the operator's doors.
//
//  - `GET /api/programmes/:slug/limits`: a programme's limits, the mode, whether the numbers are the defaults, and last
//    week's would-refuse counts by word. EXEMPT-BUT-AUTHENTICATED: its own `onRequest` takes a session OR the box token,
//    so a coordinator reads it cookieless through `ccrc-api limits show`.
//  - `POST /api/programmes/:slug/limits`: the five numbers, exactly. THE OPERATOR'S ONLY: it refuses `sign-in-unarmed`
//    unless sign-in is armed and the caller holds a session; it never consults the box token, so no coordinator or worker
//    can loosen its own limits (spec D2).
//  - `GET`/`POST /api/coord/programme-limits`: the mode (`off`, `shadow`, `on`), the POST on the same operator-only rule.
//
// Each change writes one record-only feed row naming the actor. Decisions are `programmeLimits.ts`'s; SQL is
// `programmeLimitsStore.ts`'s through `CoordStore`'s delegates.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { refuseRoute } from '../refuse.js';
import type { CoordStore } from './store.js';
import type { GateDecision } from '../auth/gate.js';
import type { NoticeSink } from '../notice.js';
import { checkMailToken, MAIL_TOKEN_HEADER, type BoxTokenHolder } from './token.js';
import { deviceActor } from '../ccdargv.js';
import { isProgramSlug } from '../../../shared/ledgers.js';
import { LIMITS_MODES, type LimitsMode, type ProgrammeLimitsView, LIMITS_WOULD_WINDOW_MS } from '../../../shared/programme-limits.js';
import { parseLimits } from './programmeLimits.js';


export interface ProgrammeLimitsRouteDeps {
  coord: CoordStore | undefined;
  authEnabled: boolean;
  sessionAuth: (req: FastifyRequest) => GateDecision;
  mailToken: () => string | BoxTokenHolder | null;
  /** The feed's record-only writer, or null when the server keeps no feed. */
  notice: NoticeSink | null;
  now: () => number;
}

export function registerProgrammeLimitsRoutes(app: FastifyInstance, deps: ProgrammeLimitsRouteDeps): void {
  const operatorOnly = (req: FastifyRequest, reply: FastifyReply): boolean => {
    if (deps.authEnabled && deps.sessionAuth(req).reason === 'session') return true;
    refuseRoute(reply, 'sign-in-unarmed', { detail: 'only the signed-in operator changes programme limits; the box token is not enough' });
    return false;
  };
  const byWhom = (req: FastifyRequest): string => deviceActor(deps.sessionAuth(req).device);
  const record = (title: string, body: string): void => {
    deps.notice?.({ kind: 'coord', sessionId: '', title, runId: null, body }, 'record-only',
      { degraded: 'programme limits written, feed archive degraded' });
  };
  const viewOf = (coord: CoordStore, slug: string): ProgrammeLimitsView => ({
    ok: true, limits: coord.programmeLimits(slug), mode: coord.limitsMode(), isDefault: coord.programmeLimitsIsDefault(slug),
    wouldLast7d: coord.limitWouldCounts(slug, deps.now() - LIMITS_WOULD_WINDOW_MS),
  });

  app.get('/api/programmes/:slug/limits', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      if (!deps.authEnabled) return undefined;
      const session = deps.sessionAuth(req);
      if (session.reason === 'session') return undefined;
      if (checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'GET /api/programmes/:slug/limits') === 'ok') return undefined;
      return refuseRoute(reply, 'unauthenticated', {
        verdict: session.verdict, detail: `this read takes a session cookie OR the box token (${MAIL_TOKEN_HEADER})`,
      });
    },
  }, async (req, reply) => {
    if (!deps.coord) return refuseRoute(reply, 'not-configured');
    const slug = (req.params as { slug: string }).slug;
    if (!isProgramSlug(slug)) return refuseRoute(reply, 'bad-request', { detail: 'slug' });
    return reply.code(200).send(viewOf(deps.coord, slug));
  });

  app.post('/api/programmes/:slug/limits', async (req, reply) => {
    if (!deps.coord) return refuseRoute(reply, 'not-configured');
    if (!operatorOnly(req, reply)) return reply;
    const slug = (req.params as { slug: string }).slug;
    if (!isProgramSlug(slug)) return refuseRoute(reply, 'bad-request', { detail: 'slug' });
    const parsed = parseLimits(req.body);
    if (!parsed.ok) return refuseRoute(reply, 'bad-request', { detail: parsed.detail });
    const before = deps.coord.programmeLimits(slug);
    deps.coord.setProgrammeLimits(slug, parsed.limits, byWhom(req), deps.now());
    const l = parsed.limits;
    record('programme limits changed', `${slug}: review ${before.reviewSoft}/${before.reviewHard} -> ${l.reviewSoft}/${l.reviewHard}, `
      + `parallel epics ${before.parallelEpics} -> ${l.parallelEpics}, idle ${before.idleWarnDays}/${before.idleCloseDays} -> `
      + `${l.idleWarnDays}/${l.idleCloseDays} days; by ${byWhom(req)}`);
    return reply.code(200).send(viewOf(deps.coord, slug));
  });

  app.get('/api/coord/programme-limits', async (_req, reply) => {
    if (!deps.coord) return refuseRoute(reply, 'not-configured');
    return reply.code(200).send({ ok: true, choice: deps.coord.limitsMode() });
  });

  app.post('/api/coord/programme-limits', async (req, reply) => {
    if (!deps.coord) return refuseRoute(reply, 'not-configured');
    if (!operatorOnly(req, reply)) return reply;
    const body = req.body as { choice?: unknown } | null | undefined;
    if (typeof body !== 'object' || body === null || Array.isArray(body) || Object.keys(body).join() !== 'choice'
      || !(LIMITS_MODES as readonly unknown[]).includes(body.choice)) {
      return refuseRoute(reply, 'bad-request', { detail: "the body is {choice:'off'|'shadow'|'on'} and nothing else" });
    }
    const choice = body.choice as LimitsMode;
    const was = deps.coord.limitsMode();
    deps.coord.setLimitsMode(choice, deps.now());
    if (was !== choice) record('programme limits mode changed', `programme limits: ${was} -> ${choice}; by ${byWhom(req)}`);
    return reply.code(200).send({ ok: true, choice: deps.coord.limitsMode() });
  });
}
