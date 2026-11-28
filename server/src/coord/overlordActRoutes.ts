// The Overlord's act read and its Seen door (Overlord spec §10.1, "The act read", §11.4; plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-reads.md` §3, AR4 to AR8, Task A4). Ring L4, context C5: two routes,
// a routes file of their own (slug `act-doors-in-their-own-routes-file`), because the designation doors' file holds no box-token
// lane and the read is one.
//
//   GET  /api/acts?programme=<slug>   a programme's acts: the coordinator's five fields with a valid box token, armed or dark;
//                                     the console's whole row, masked, with no token and the session check
//   POST /api/acts/:id/seen           the operator's Seen on any act, through the account gate (no step-up)
//
// BOTH REFUSE `capability-missing` UNTIL `overlord-route-v1` (AR7, §11.4): the server's own words, read at the call, as gate step
// 2 reads them. Each asks its credential first (the read its arm, Seen the account gate, so a dark box answers Seen
// `auth-off`), so an anonymous caller learns nothing of the server's words. No act exists before that word ships, so the console loses nothing.
//
// THE CREDENTIAL CHOOSES THE ARM (AR6, `overlordActViews.ts#actReadArm`). The read is EXEMPT-BUT-AUTHENTICATED in
// `auth/gate.ts`, the goals read's shape: this route's own `onRequest` is the whole check. It takes no attribution and no
// ownership check: the five fields carry no words, so a coordinator reading another programme's acts learns only what the
// coordinator doors already show.
//
// A PROGRAMME'S ACTS INCLUDE ITS REQUESTS' ACTS (AR4): the request ids come from the request store's own reader, and an owner
// that cannot be read answers 502 `unmeasured`, never "not this programme".
//
// The handlers decide nothing: every rule is a decider's (`overlordActViews.ts`), every read a store's.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { shapeProgramSlug } from '../../../shared/api.js';
import { ACT_READ_LIMIT, ACT_READ_WINDOW_MS } from '../../../shared/overlordActs.js';
import type { AccountGate } from '../accounts/gate.js';
import type { GateDecision } from '../auth/gate.js';
import { refuseRoute } from '../refuse.js';
import { actReadArm, actReadProjection, actViewOf, type ActRow } from './overlordActViews.js';
import { MAIL_TOKEN_HEADER, checkMailToken, type BoxTokenHolder } from './token.js';

/** The capability word both doors wait for (§11.4). */
export const ACT_ROUTE_WORD = 'overlord-route-v1';

/** A read that could not be made answers why, never an empty value. */
type Read<T> = { readonly kind: 'measured'; readonly value: T } | { readonly kind: 'unmeasured'; readonly why: string };
/** The doors' store, declared here by its consumer and met by `overlordActsStore.ts#actDoorsStoreOf`, so the doors hold no
 *  database handle. `programmeActs` includes the programme's requests' acts, through the request store's own reader. */
export interface ActDoorsStore {
  programmeActs(slug: string, since: number, limit: number): Read<readonly ActRow[]>;
  seen(id: number, at: number): Read<'seen' | 'already' | 'unknown'>;
  row(id: number): Read<ActRow | 'absent'>;
}

export interface OverlordActRouteDeps {
  /** The account gate, for Seen (`cap: null`, no step-up). */
  readonly gate: AccountGate;
  /** `cfg.authEnabled`. */
  readonly authEnabled: boolean;
  /** The session question, for the console's arm. */
  readonly sessionAuth: (req: FastifyRequest) => GateDecision;
  /** The box token as the server holds it, or null when it was never given one. */
  readonly mailToken: () => string | BoxTokenHolder | null;
  /** `SERVER_CAPS`, read at the call. */
  readonly serverWords: () => readonly string[];
  /** The doors' store, absent on a server with no coordination store (a test server, a script). */
  readonly store: () => ActDoorsStore | undefined;
  readonly now: () => number;
  /** Told after a Seen moved a row: "Calls made for you" may change. */
  readonly changed: () => void;
}

const NOT_CONFIGURED = 'this server has no coordination store';
const idOf = (raw: unknown): number | null =>
  typeof raw === 'string' && /^[1-9][0-9]{0,15}$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null;
const slugOf = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null;
  const shaped = shapeProgramSlug(raw);
  return shaped.ok && shaped.slug === raw ? raw : null;
};

export function registerOverlordActRoutes(app: FastifyInstance, deps: OverlordActRouteDeps): void {
  const capable = (reply: FastifyReply): boolean => {
    if (deps.serverWords().includes(ACT_ROUTE_WORD)) return true;
    refuseRoute(reply, 'capability-missing', { detail: `this server does not hold ${ACT_ROUTE_WORD}`, needs: ACT_ROUTE_WORD });
    return false;
  };

  app.get('/api/acts', async (req, reply) => {
    // The credential is asked BEFORE the capability word: an anonymous caller on an armed box learns nothing of the server's words.
    const token = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'GET /api/acts');
    const arm = actReadArm({ token, authEnabled: deps.authEnabled, session: deps.authEnabled && deps.sessionAuth(req).reason === 'session' });
    if (arm === 'unauthenticated') {
      return refuseRoute(reply, 'unauthenticated', { detail: `this read takes a session cookie OR the box token (${MAIL_TOKEN_HEADER})` });
    }
    if (!capable(reply)) return reply;
    const slug = slugOf((req.query as { programme?: unknown }).programme);
    if (slug === null) return refuseRoute(reply, 'bad-request', { detail: 'programme must be a programme slug' });
    const store = deps.store();
    if (store === undefined) return refuseRoute(reply, 'not-configured', { detail: NOT_CONFIGURED });
    const acts = store.programmeActs(slug, deps.now() - ACT_READ_WINDOW_MS, ACT_READ_LIMIT);
    if (acts.kind === 'unmeasured') return refuseRoute(reply, 'unmeasured', { detail: `the acts could not be read: ${acts.why}` });
    return arm === 'coordinator'
      ? reply.code(200).send({ ok: true, acts: acts.value.map(actReadProjection) })
      : reply.code(200).send({ ok: true, acts: acts.value.map(actViewOf), measures: null });
  });

  app.post('/api/acts/:id/seen', async (req, reply) => {
    if (!deps.gate(req, reply, { cap: null }).pass) return reply;
    if (!capable(reply)) return reply;
    const id = idOf((req.params as { id?: unknown }).id);
    if (id === null) return refuseRoute(reply, 'bad-request', { detail: 'the act id must be a positive integer' });
    const store = deps.store();
    if (store === undefined) return refuseRoute(reply, 'not-configured', { detail: NOT_CONFIGURED });
    const seen = store.seen(id, deps.now());
    if (seen.kind === 'unmeasured') return refuseRoute(reply, 'unmeasured', { detail: `the act could not be marked: ${seen.why}` });
    if (seen.value === 'unknown') return refuseRoute(reply, 'unknown-act', { detail: `no act ${id}` });
    if (seen.value === 'seen') deps.changed();
    const row = store.row(id);
    return row.kind === 'unmeasured' || row.value === 'absent'
      ? refuseRoute(reply, 'unmeasured', { detail: `act ${id} could not be read back` })
      : reply.code(200).send({ ok: true, act: actViewOf(row.value) });
  });
}
