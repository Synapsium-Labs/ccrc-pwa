// L4 delivery, context C12 (Kit): the console sign-in doors for remote OAuth MCP services (Kit W5, Task 6; plan
// 2026-12-02-kit-w5-oauth). The operator signs in once, in the console; the server keeps the tokens in its own slots.
//
//   GET  /api/kit/services                          each remote service's sign-in view and the homes' fallback line
//   POST /api/kit/services/:service/sign-in         body { mode: 'callback' | 'paste' }: the authorization URL (STEP-UP)
//   GET  /api/kit/oauth/callback?code&state         the callback mode's finish: a 303 to the Kit page with `signin=<word>`
//   POST /api/kit/services/:service/sign-in/code    body { url }: the paste mode's finish, the same exchange
//   POST /api/kit/services/:service/check           the catalog fetched again (and the token refreshed when due)
//   POST /api/kit/services/:service/sign-out        revoked best effort, then every slot and the row removed
//
// THE GATES. Every door asks the account gate (`accounts/gate.ts`) first, with `cap: null` (no ccd verb), so each refuses
// `auth-off` while sign-in is dark and `unauthenticated` without a session (the callback answers either as its 303 to the Kit
// page with the word, `callbackGate`, final review M8). Only the sign-in takes the step-up: a sign-out is a
// narrowing and is one tap (open choice 8, ruled). No door consults the box token, and none is EXEMPT. The callback is a
// top-level navigation back from the service, which carries the console's `SameSite=Lax` cookie; its flow must be this console
// session's (`sessionIdHash`, the gate's hash of the cookie it verified). The Shadow lanes row `kit-gateway-oauth` governs only
// sessions' calls (Task 7): a sign-in and a catalog fetch are the operator's acts and reach the service in Shadow too.
//
// DECIDE IN L1, ACT HERE. The doors parse, ask the gate, call the one composition (`oauthSession.ts`) and map its words to HTTP;
// the fallback line is `shared/kit.ts#signInHomesOf`'s. The callback answers a 303 to the console's Kit route with a word,
// never a page that echoes its query. The paste door's body is the pasted address, which carries the code, so the route takes
// `credentialBodyRoute`'s fixed body-error words, and the address is never echoed, logged or put in a feed row.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { KIT_REMOTE_SERVICES } from '../../../shared/gateway.js';
import { signInHomesOf, type CensusHome, type KitServicesAnswer, type SignInService } from '../../../shared/kit.js';
import { credentialBodyRoute, type AccountGate } from '../accounts/gate.js';
import { refuseRoute } from '../refuse.js';
import type { CallbackQuery } from './oauthPolicy.js';
import type { CatalogAnswer, OAuthSession, OAuthSessionRefusal, PassthroughService } from './oauthSession.js';

/** The homes the census read, or null when none could be read (the fallback line is then null). */
export type KitOAuthHomes = () => Promise<readonly Pick<CensusHome, 'mcpSignIns'>[] | null>;

export interface KitOAuthRouteDeps {
  readonly gate: AccountGate;
  /** The one sign-in composition, or undefined when this server has no coordination store (`store-unavailable`). */
  readonly session: () => OAuthSession | undefined;
  /** `CCRC_ORIGIN`, or null when it is unset (the callback mode then refuses `origin-unset`). */
  readonly origin: () => string | null;
  readonly homes: KitOAuthHomes;
}

/** The console's Kit route, where the callback sends the browser back. */
export const KIT_PAGE_PATH = '/kit';
/** The paste door's body cap: an address is a few hundred bytes. */
const PASTE_BODY_LIMIT = 16 * 1024;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const refused = (reply: FastifyReply, r: OAuthSessionRefusal): FastifyReply =>
  refuseRoute(reply, r.word, r.detail === undefined ? {} : { detail: r.detail });
const catalogWire = (c: CatalogAnswer): Record<string, unknown> => (c.ok ? c : { ok: false, word: c.word });

/**
 * The account gate for the callback alone (final review M8). The callback is a top-level navigation back from the service, so a
 * JSON refusal is a page of raw JSON the operator lands on. The gate answers into a stand-in for the reply that keeps the
 * refusal's word instead of sending it (its headers, `no-store` among them, still reach the real reply), and the door answers
 * that word as it answers every other outcome: a 303 to the Kit page with `signin=<word>`. A refusal that carried no readable
 * word is `internal`. The server-wide session hook (`auth/gate.ts`) runs before this route and is not this wrapper's: armed,
 * a caller with no live session is refused there.
 */
function callbackGate(gate: AccountGate, req: FastifyRequest, reply: FastifyReply): { pass: true; sessionIdHash: string } | { pass: false; word: string } {
  let word: string | null = null;
  const sink: FastifyReply = new Proxy(reply, {
    get(target, prop) {
      if (prop === 'code' || prop === 'status') return () => sink;
      if (prop === 'header') return (name: string, value: unknown) => { target.header(name, value); return sink; };
      if (prop === 'send') {
        return (payload: unknown) => {
          word = isRecord(payload) && typeof payload['error'] === 'string' ? payload['error'] : null;
          return sink;
        };
      }
      const v: unknown = Reflect.get(target, prop, target);
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
  const answer = gate(req, sink, { cap: null, stepUp: false });
  return answer.pass ? { pass: true, sessionIdHash: answer.sessionIdHash } : { pass: false, word: word ?? 'internal' };
}

/** The callback's one answer: a 303 to the Kit page with a word of the server's own vocabulary, never the query. */
const toKitPage = (reply: FastifyReply, word: string): FastifyReply => reply.redirect(`${KIT_PAGE_PATH}?signin=${encodeURIComponent(word)}`, 303);

export function registerKitOAuthRoutes(app: FastifyInstance, deps: KitOAuthRouteDeps): void {
  /** The composition and the served service the path names, or the refusal that has already answered. */
  const serviceOf = (reply: FastifyReply, params: unknown): { session: OAuthSession; service: PassthroughService } | null => {
    const session = deps.session();
    if (session === undefined) {
      refuseRoute(reply, 'store-unavailable', { detail: 'the coordination store is not wired on this server' });
      return null;
    }
    const service = isRecord(params) ? params['service'] : undefined;
    if (typeof service !== 'string' || !session.has(service)) {
      refuseRoute(reply, 'kit-service-unknown');
      return null;
    }
    return { session, service };
  };

  app.get('/api/kit/services', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: false });
    if (!gate.pass) return reply;
    const session = deps.session();
    if (session === undefined) return refuseRoute(reply, 'store-unavailable', { detail: 'the coordination store is not wired on this server' });
    const homes = await deps.homes();
    const services: SignInService[] = Object.entries(KIT_REMOTE_SERVICES).map(([name, { host, adapter }]) => {
      const view = adapter !== null && session.has(adapter)
        ? session.view(adapter)
        : { state: 'signed-out' as const, signedInAt: null, expiresAt: null, tools: null, dropped: 0 };
      return { service: name, host, adapter, ...view, homes: homes === null ? null : signInHomesOf(homes, host) };
    });
    return { v: 1, services } satisfies KitServicesAnswer;
  });

  app.post('/api/kit/services/:service/sign-in', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: true });
    if (!gate.pass) return reply;
    const got = serviceOf(reply, req.params);
    if (got === null) return reply;
    const mode = isRecord(req.body) ? req.body['mode'] : undefined;
    if (mode !== 'callback' && mode !== 'paste') return refuseRoute(reply, 'bad-request', { detail: "the body is { mode: 'callback' | 'paste' }" });
    const r = await got.session.begin(got.service, mode, gate.sessionIdHash, deps.origin());
    if (!r.ok) return refused(reply, r);
    return { ok: true, authorizeUrl: r.authorizeUrl };
  });

  app.get('/api/kit/oauth/callback', async (req, reply) => {
    const gate = callbackGate(deps.gate, req, reply);
    if (!gate.pass) return toKitPage(reply, gate.word);
    const session = deps.session();
    let word: string;
    if (session === undefined) {
      word = 'store-unavailable';
    } else {
      const q = isRecord(req.query) ? req.query : {};
      const query: CallbackQuery = {};
      const state = str(q['state']);
      const code = str(q['code']);
      const error = str(q['error']);
      if (state !== undefined) query.state = state;
      if (code !== undefined) query.code = code;
      if (error !== undefined) query.error = error;
      const r = await session.finishCallback(query, gate.sessionIdHash);
      word = r.ok ? 'signed-in' : r.word;
    }
    // A word of the server's own vocabulary, never the query: the page reads it, and the browser's history holds nothing more.
    return toKitPage(reply, word);
  });

  app.post('/api/kit/services/:service/sign-in/code', credentialBodyRoute(PASTE_BODY_LIMIT), async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: false });
    if (!gate.pass) return reply;
    const got = serviceOf(reply, req.params);
    if (got === null) return reply;
    const url = isRecord(req.body) ? req.body['url'] : undefined;
    if (typeof url !== 'string') return refuseRoute(reply, 'bad-request', { detail: 'the body is { url: string }' });
    const r = await got.session.finishPaste(got.service, url, gate.sessionIdHash);
    if (!r.ok) return refused(reply, r);
    return { ok: true, state: 'signed-in', catalog: catalogWire(r.catalog) };
  });

  app.post('/api/kit/services/:service/check', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: false });
    if (!gate.pass) return reply;
    const got = serviceOf(reply, req.params);
    if (got === null) return reply;
    const r = await got.session.check(got.service);
    if (!r.ok) return refused(reply, r);
    return r;
  });

  app.post('/api/kit/services/:service/sign-out', async (req, reply) => {
    const gate = deps.gate(req, reply, { cap: null, stepUp: false });
    if (!gate.pass) return reply;
    const got = serviceOf(reply, req.params);
    if (got === null) return reply;
    const r = await got.session.signOut(got.service);
    if (!r.ok) return refused(reply, r);
    return r;
  });
}
