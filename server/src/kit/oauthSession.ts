// L3 adapter composition, context C12 (Kit): the console sign-in's ONE composition per server (Kit W5, Task 6; plan
// 2026-12-02-kit-w5-oauth). It composes the sign-in store (`oauthStore.ts`), the OAuth HTTP adapter (`oauthHttp.ts`) and the MCP
// client (`mcpRemote.ts`) over the passthrough rows, and is built once in `server.ts` and handed to the sign-in doors
// (`oauthRoutes.ts`) and to the gateway's passthrough lane (Task 7). It decides nothing of its own: the callback's verdict,
// the PKCE pair, the authorization URL, the registration body and the catalog pass are `oauthPolicy.ts`'s.
//
// What it holds, in its own closure and never at module scope, so a new server instance starts with none of it:
// - THE DISCOVERED METADATA per service: discovered at every sign-in's start, and again whenever it is not held (after a
//   restart, the first refresh or revocation discovers it).
// - THE PENDING FLOWS, keyed by state: at most `MAX_PENDING_FLOWS`, the oldest dropped; a new sign-in for a service drops that
//   service's older flows, so their states then read `oauth-state-unknown`. A restart loses them all (Review Focus 5). A flow
//   begun for a redirect the stored client was not registered for carries its own new registration (the client id and any
//   client secret) in memory, and the store records it only once that flow's exchange has succeeded, just before its tokens:
//   a new client drops the stored tokens, so a sign-in begun in the other mode and abandoned or refused leaves a working
//   sign-in standing. The held secret is cleared once its flow is used, and is never logged or answered.
// - THE SERVICES IN FLIGHT: a service is in flight while its exchange and the catalog fetch that follows run, and while its
//   sign-out revokes and removes; then a new sign-in, a finish, a Check again and a sign-out of that service answer
//   `oauth-busy`, and only then.
// - THE SERVICES STARTING (review 4749 F5, F14): one sign-in per service starts at a time. A service is starting from a
//   sign-in's first check until its pending flow is stored (its discovery and any registration between); a second press of
//   Sign in meanwhile answers `oauth-busy`, so nothing registers twice. A press after the flow is stored starts anew and
//   replaces that flow, as before.
// - THE LIVE CATALOG FETCHES (final review I2 and T7-4): the one the tools door has running per service, which a second ask
//   joins; none is started within `CATALOG_RETRY_AFTER_MS` of a failed fetch (`catalogFetchHeld`).
// - THE LAST FAILED CATALOG FETCH per service (review 4749 F9b, I1), its word and when it ended: set by every catalog fetch that
//   fails (live, Check again, the one after a sign-in), cleared by every one that succeeds and by a sign-out. The one record of
//   the fact: the retry hold reads it, and the Kit page reads it through `catalogFailed()`.
// - THE TOKEN EACH SERVICE'S MCP SESSION WAS MADE WITH, as its sha256 alone (final review M4): when the access token changes (a
//   refresh after a 401 or when due, a new sign-in), the MCP client's kept session for the service is dropped before the act, and
//   a sign-out drops it too, so a session made under one sign-in is never sent with another's token.
//
// ONE BUDGET PER ANSWER (final review I2): every act through the held access (the catalog fetch and the gateway's tool call) runs
// under one deadline, `PASSTHROUGH_ANSWER_BUDGET_MS`, over the access read, any refresh and discovery, the act and its one
// retry, inside the session client's own 30 s bound. Past it the answer is `service-unreachable`, and the act's signal is aborted.
// A call that ran out of time may still have completed at the service: the gateway never retries it.
//
// Every answer is a word and, where the adapter gave one, a detail that names a step and a status. No token, refresh token,
// client secret, code, verifier or pasted address goes into an answer, a console line or a throw. The one console line it
// writes is the refresher's, which names the service alone.
import type { AccessWord, OAuthCatalogRead, OAuthSignInView, OAuthStore, RefreshAnswer } from './oauthStore.js';
import {
  PASTE_REDIRECT_URI, authorizeUrl, callbackRedirectUri, callbackVerdict, catalogFetchHeld, catalogOf, pastedCallback, pkcePair,
  registrationBody, type CallbackQuery, type OAuthMeta, type PendingFlow,
} from './oauthPolicy.js';
import type { OAuthHttp, RevokeAnswer } from './oauthHttp.js';
import type { McpRemote, McpRemoteFailure, McpRemoteWord, RemoteMcpResult } from './mcpRemote.js';
import type { PassthroughGatewayTool } from '../../../shared/gateway.js';
import type { KitGatewayRefusal, KitOauthRefusal } from '../../../shared/refusal.js';

/** A passthrough service: one the gateway reaches with the console's sign-in. */
export type PassthroughService = PassthroughGatewayTool['service'];

/** What the composition reads of a passthrough row: the MCP URL (the resource every token is for) and the issuer. */
export interface OAuthSessionRow { readonly mcpUrl: string; readonly issuer: string }
export type OAuthSessionRows = Readonly<Partial<Record<PassthroughService, OAuthSessionRow>>>;

/** The most pending flows held at once, across services. */
export const MAX_PENDING_FLOWS = 8;
/** The octets a flow's state is made from (hex, 64 characters). */
const STATE_OCTETS = 32;
/** The octets the PKCE verifier is made from (`oauthPolicy.ts#pkcePair` takes exactly 32). */
const VERIFIER_OCTETS = 32;
/** The most one act through the held access takes before it answers `service-unreachable` (final review I2): the gateway's
 *  passthrough answer, well inside the session client's 30 s bound (`ccd/ccrc-api`'s `curl -m 30`). */
export const PASSTHROUGH_ANSWER_BUDGET_MS = 25_000;

/** A word the composition answers, with a detail when the adapter gave one. Every word is a route refusal of `shared/refusal.ts`. */
export type OAuthSessionWord = KitOauthRefusal | KitGatewayRefusal | 'bad-request';
export type OAuthSessionRefusal = { ok: false; word: OAuthSessionWord; detail?: string };

export interface OAuthSessionDeps {
  store: OAuthStore;
  http: OAuthHttp;
  mcp: McpRemote;
  rows: OAuthSessionRows;
  /** `n` random octets (`node:crypto`'s, in production). */
  random: (n: number) => Uint8Array;
  sha256: (s: string) => Uint8Array;
  now: () => number;
  /** The answer budget (`PASSTHROUGH_ANSWER_BUDGET_MS` when absent): a loopback rig's shorter one, so a stalled fixture is
   *  measured in a second rather than in 25. */
  answerBudgetMs?: number;
}

export type CatalogAnswer = { ok: true; tools: number; dropped: number } | OAuthSessionRefusal;

/** The tools door's ask for a live catalog fetch (`liveCatalog`): one it `started` (its starter records the outcome), one already
 *  running that it `joined`, or `held` (none started: the last one failed within `CATALOG_RETRY_AFTER_MS`). `done` never rejects. */
export type LiveCatalogFetch = { kind: 'started' | 'joined'; done: Promise<CatalogAnswer> } | { kind: 'held' };

/** The words an act through the held access can answer: the store's (`accessFor`), and the adapter's own but its internal 401,
 *  which the one retry turns into `service-sign-in-expired`. */
export type AccessActWord = AccessWord | Exclude<McpRemoteWord, 'service-unauthorized'>;
/** One tool call's answer: the remote's result, or a word and, where the adapter gave one, its detail. */
export type CallToolAnswer = { ok: true; result: RemoteMcpResult } | { ok: false; word: AccessActWord; detail?: string };

/** One token's revocation at sign-out: the adapter's answer; `skipped` when no such token is held (or no client is registered);
 *  `unmeasured` when the client, the token's slot or the store's access read could not be read, so nothing was sent. */
export type SignOutRevoke = RevokeAnswer | 'skipped' | 'unmeasured';
export type SignOutAnswer = { ok: true; signedOut: boolean; revoked: { refresh: SignOutRevoke; access: SignOutRevoke } };

/** A pending flow as the composition holds it: the policy's flow, and the new client it registered when the stored one was
 *  for another redirect (null when the stored client serves it). The registration is recorded only after the exchange. */
type HeldFlow = PendingFlow & { registered: { clientId: string; clientSecret: string | null } | null };

export interface OAuthSession {
  /** True when the service has a passthrough row this composition serves. */
  has(service: string): service is PassthroughService;
  /** The passthrough services, in the rows' order. */
  services(): PassthroughService[];
  rowOf(service: PassthroughService): OAuthSessionRow;
  view(service: PassthroughService): OAuthSignInView;
  catalog(service: PassthroughService): OAuthCatalogRead;
  /** A sign-in's start: discovers, registers when the stored client's redirect differs, keeps the pending flow, and answers the
   *  authorization URL. `origin` is `CCRC_ORIGIN`, or null when unset (the callback mode then refuses `origin-unset`). */
  begin(service: PassthroughService, mode: PendingFlow['mode'], consoleSession: string, origin: string | null):
    Promise<{ ok: true; authorizeUrl: string } | OAuthSessionRefusal>;
  /** The callback door's finish: the flow by its state, of the callback mode, of this console session. */
  finishCallback(q: CallbackQuery, consoleSession: string): Promise<{ ok: true; catalog: CatalogAnswer } | OAuthSessionRefusal>;
  /** The paste door's finish: the pasted address, on the paste redirect, for a paste flow of this service and session. */
  finishPaste(service: PassthroughService, pasted: string, consoleSession: string): Promise<{ ok: true; catalog: CatalogAnswer } | OAuthSessionRefusal>;
  /** The store's refresher over `oauthHttp.refresh`, with the held client id and the row's MCP URL as the resource. */
  refresherFor(service: PassthroughService): (refreshToken: string) => Promise<RefreshAnswer>;
  /** The access token for one call to the service, refreshed on demand (`OAuthStore.accessFor` with `refresherFor`). */
  access(service: PassthroughService, now: number, o?: { refused?: string }): ReturnType<OAuthStore['accessFor']>;
  /** The tool list fetched through the held access (once more after a 401, with the refused token named), passed through the
   *  catalog pass, and stored. A second 401 answers `service-sign-in-expired`. Within the one answer budget. */
  fetchCatalog(service: PassthroughService, now: number): Promise<CatalogAnswer>;
  /** The tools door's catalog fetch in live (final review I2, T7-4): `fetchCatalog`, at most one running per service (a second
   *  ask joins it), and none started within `CATALOG_RETRY_AFTER_MS` of a failed one (any fetch's, as `catalogFailed` keeps it),
   *  measured on this composition's clock. */
  liveCatalog(service: PassthroughService, now: number): LiveCatalogFetch;
  /** Each service whose last catalog fetch failed (any fetch: the live one, Check again, the one after a sign-in): its word and
   *  when it ended. A service is absent once a fetch succeeds or it is signed out. A copy: changing it changes nothing here. */
  catalogFailed(): Record<string, { word: string; at: number }>;
  /** One tool call to the service through the held access (Kit W5 Task 7, the gateway's passthrough), with the same one retry as
   *  `fetchCatalog`: after a 401, the store is asked once more with the refused token named, and the call is made once more; a
   *  second 401 answers `service-sign-in-expired`. A failure's detail is the adapter's, which can carry the remote's own text:
   *  the caller masks it before it answers anyone. */
  callTool(service: PassthroughService, remoteName: string, args: Record<string, unknown>, now: number): Promise<CallToolAnswer>;
  /** The operator's Check again: `fetchCatalog` now, refused `oauth-busy` while the service's exchange or sign-out is in flight. */
  check(service: PassthroughService): Promise<CatalogAnswer>;
  /** Revokes the held refresh token, then the held access token, both best effort, then removes every slot and the row. The
   *  service is in flight throughout. */
  signOut(service: PassthroughService): Promise<SignOutAnswer | OAuthSessionRefusal>;
  /** The MCP client the composition uses, for the gateway's calls (Task 7). */
  readonly mcp: McpRemote;
}

const hex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

export function oauthSession(deps: OAuthSessionDeps): OAuthSession {
  const { store, http, mcp, rows } = deps;
  const metas = new Map<PassthroughService, OAuthMeta>();
  const flows = new Map<string, HeldFlow>();
  const inFlight = new Set<PassthroughService>();
  /** The services whose sign-in is starting: from `begin`'s first check until its flow is stored (review 4749 F5, F14). */
  const starting = new Set<PassthroughService>();
  const catalogFetches = new Map<PassthroughService, Promise<CatalogAnswer>>();
  /** THE ONE RECORD of each service's last failed catalog fetch (review 4749 F9b, I1): its word and when it ended, set by every
   *  `fetchCatalog` that fails (the tools door's live fetch, Check again, the fetch after a sign-in) and cleared by every one that
   *  succeeds and by a sign-out. The live fetch's retry hold reads its time; the Kit page reads it through `catalogFailed()`. */
  const catalogFailed = new Map<PassthroughService, { word: string; at: number }>();
  /** The sha256 (hex) of the access token each service's MCP session was made with: never the token itself. */
  const sessionToken = new Map<PassthroughService, string>();
  const budgetMs = deps.answerBudgetMs ?? PASSTHROUGH_ANSWER_BUDGET_MS;
  const refuse = (word: OAuthSessionWord, detail?: string): OAuthSessionRefusal => (detail === undefined ? { ok: false, word } : { ok: false, word, detail });

  const has = (service: string): service is PassthroughService => Object.hasOwn(rows, service) && rows[service as PassthroughService] !== undefined;
  const rowOf = (service: PassthroughService): OAuthSessionRow => {
    const row = rows[service];
    if (row === undefined) throw new Error('the sign-in composition holds no passthrough row for this service');
    return row;
  };

  /** The service's metadata: discovered afresh when `fresh` or not held, and held on a pass. */
  const metaFor = async (service: PassthroughService, fresh: boolean): Promise<{ ok: true; meta: OAuthMeta } | OAuthSessionRefusal> => {
    const held = metas.get(service);
    if (!fresh && held !== undefined) return { ok: true, meta: held };
    const d = await http.discover(rowOf(service));
    if (!d.ok) return refuse(d.word, d.detail);
    metas.set(service, d.meta);
    return { ok: true, meta: d.meta };
  };

  const dropFlowsOf = (service: PassthroughService): void => {
    for (const [state, f] of flows) if (f.service === service) flows.delete(state);
  };

  const refresherFor = (service: PassthroughService) => async (refreshToken: string): Promise<RefreshAnswer> => {
    const client = store.client(service);
    if (client.kind !== 'read') return 'unreachable';
    const m = await metaFor(service, false);
    if (!m.ok) return 'unreachable';
    const v = await http.refresh(m.meta, client.clientId, refreshToken, rowOf(service).mcpUrl, deps.now());
    if (v === 'refresh-refused') {
      // The store keeps the held token while it lives (`unreachable`); this line keeps the distinction from being lost silently.
      console.warn(`ccrc-server: kit oauth: ${service} refresh refused by the service`);
      return 'unreachable';
    }
    if (v === 'client-refused') {
      // The store expires the sign-in and forgets the client (review 4749 F4): the console then offers "sign in again".
      console.warn(`ccrc-server: kit oauth: ${service} refused the registered client; the sign-in is expired and the client forgotten`);
    }
    return v;
  };

  const access: OAuthSession['access'] = (service, now, o = {}) => store.accessFor(service, now, refresherFor(service), o);

  /** The MCP session the service holds, dropped when the token about to be sent is not the one it was made with (M4). */
  const sessionFor = (service: PassthroughService, token: string): void => {
    const digest = hex(deps.sha256(token));
    if (sessionToken.get(service) === digest) return;
    mcp.forget(rowOf(service));
    sessionToken.set(service, digest);
  };

  /** THE ONE RETRY, owned here for every act through the held access (the catalog fetch and the gateway's tool call): the held
   *  token, the act; on a 401, the store asked once more with the refused token named (it refreshes, or hands the token another
   *  caller's refresh already put in its place), and the act once more; a second 401 is `service-sign-in-expired`. Never more.
   *  All of it within THE ONE BUDGET (I2): a deadline inside this call, its timer a local cleared when the call ends; past it the
   *  answer is `service-unreachable` and the act's signal is aborted, so the MCP client stops too. */
  const withAccess = async <T extends { ok: true }>(service: PassthroughService, now: number,
    act: (token: string, signal: AbortSignal) => Promise<T | McpRemoteFailure>): Promise<T | { ok: false; word: AccessActWord; detail?: string }> => {
    const controller = new AbortController();
    const run = async (): Promise<T | { ok: false; word: AccessActWord; detail?: string }> => {
      const first = await access(service, now);
      if ('word' in first) return { ok: false, word: first.word };
      sessionFor(service, first.token);
      let done = await act(first.token, controller.signal);
      if (!done.ok && done.word === 'service-unauthorized') {
        const again = await access(service, now, { refused: first.token });
        if ('word' in again) return { ok: false, word: again.word };
        sessionFor(service, again.token);
        done = await act(again.token, controller.signal);
      }
      if (done.ok) return done;
      return done.word === 'service-unauthorized' ? { ok: false, word: 'service-sign-in-expired' } : { ok: false, word: done.word, detail: done.detail };
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<{ ok: false; word: 'service-unreachable'; detail: string }>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve({ ok: false, word: 'service-unreachable', detail: `no answer within the gateway's ${budgetMs / 1000} s budget` });
      }, budgetMs);
    });
    try {
      return await Promise.race([run(), late]);
    } finally {
      clearTimeout(timer);
    }
  };

  /** Every catalog fetch: the fetch, its outcome kept in `catalogFailed` (a throw is kept as `service-unreachable`, then thrown on). */
  const fetchCatalog = async (service: PassthroughService, now: number): Promise<CatalogAnswer> => {
    let answer: CatalogAnswer;
    try {
      answer = await fetchCatalogOnce(service, now);
    } catch (e) {
      catalogFailed.set(service, { word: 'service-unreachable', at: deps.now() });
      throw e;
    }
    if (answer.ok) catalogFailed.delete(service);
    else catalogFailed.set(service, { word: answer.word, at: deps.now() });
    return answer;
  };

  const fetchCatalogOnce = async (service: PassthroughService, now: number): Promise<CatalogAnswer> => {
    const row = rowOf(service);
    const listed = await withAccess(service, now, (token, signal) => mcp.listTools(row, token, signal));
    if (!listed.ok) return refuse(listed.word, listed.detail);
    // Dropped: the entries the MCP client skipped (no name, or no object input schema) and the names the catalog pass could not make.
    const pass = catalogOf(service, listed.tools);
    const tools = pass.tools;
    const dropped = pass.dropped + listed.dropped;
    if (store.saveCatalog(service, tools, dropped, now) === 'no-row') return refuse('service-signed-out');
    return { ok: true, tools: tools.length, dropped };
  };

  const liveCatalog = (service: PassthroughService, now: number): LiveCatalogFetch => {
    const running = catalogFetches.get(service);
    if (running !== undefined) return { kind: 'joined', done: running };
    if (catalogFetchHeld(catalogFailed.get(service)?.at ?? null, deps.now())) return { kind: 'held' };
    // `fetchCatalog` keeps the outcome in `catalogFailed`, a throw included.
    const done = fetchCatalog(service, now)
      .catch((): CatalogAnswer => {
        console.warn(`ccrc-server: kit oauth: a catalog fetch for ${service} failed with a throw`);
        return refuse('service-unreachable');
      })
      .then((answer) => {
        catalogFetches.delete(service);
        return answer;
      });
    catalogFetches.set(service, done);
    return { kind: 'started', done };
  };

  /** Best-effort revocation of tokens ccrc drops without keeping (review 4749 F7): the tokens a client change drops, and the tokens
   *  an exchange obtained but could not store. Started and never awaited: no answer waits on it or reads its outcome, a failure
   *  or a throw is swallowed, and nothing is logged, so no value reaches a line. Each value goes to the revocation endpoint and
   *  nowhere else, sent with the client it was issued to. */
  const revokeDropped = (service: PassthroughService, clientId: string, tokens: readonly (string | null)[]): void => {
    const held = tokens.filter((t): t is string => t !== null && t !== '');
    if (held.length === 0) return;
    void (async () => {
      const m = await metaFor(service, false);
      if (!m.ok) return;
      for (const token of held) await http.revoke(m.meta, clientId, token).catch(() => 'failed' as const);
    })().catch(() => undefined);
  };

  /** The exchange both doors share: the flow is marked used before the code is sent; a flow's own new registration is recorded
   *  only after the exchange succeeded, then the tokens are stored and the catalog fetched once. The service is in flight
   *  throughout. */
  const exchange = async (verdictFlow: PendingFlow, code: string): Promise<{ ok: true; catalog: CatalogAnswer } | OAuthSessionRefusal> => {
    const service = verdictFlow.service;
    // Every flow is begun for a served service; a flow naming another reads as no flow at all.
    const flow = flows.get(verdictFlow.state);
    if (!has(service) || flow === undefined) return refuse('oauth-state-unknown');
    if (inFlight.has(service)) return refuse('oauth-busy');
    flow.used = true;
    inFlight.add(service);
    const registered = flow.registered;
    flow.registered = null;
    try {
      const client = store.client(service);
      if (client.kind === 'unreadable') return refuse('service-unmeasured', client.detail);
      let clientId: string;
      if (registered !== null) {
        clientId = registered.clientId;
      } else {
        // A client registered since for another redirect, or none at all: the code was issued to a client the store no longer holds.
        if (client.kind === 'absent' || client.redirectUri !== flow.redirectUri) return refuse('oauth-exchange-refused', 'the registered client changed since this sign-in began');
        clientId = client.clientId;
      }
      const m = await metaFor(service, false);
      if (!m.ok) return m;
      const x = await http.exchange(m.meta, clientId, code, flow.verifier, flow.redirectUri, rowOf(service).mcpUrl, deps.now());
      if (!x.ok) return refuse(x.word, x.detail);
      // Tokens just obtained and not kept are revoked, best effort, never awaited (F7): the grant does not stay live at the service.
      const unkept = (): void => revokeDropped(service, clientId, [x.tokens.refresh, x.tokens.access]);
      if (registered !== null) {
        // Only now does the new client replace the stored one (which drops the stored tokens, revoked best effort with the client
        // they were issued to): the new tokens follow at once.
        const kept = await store.saveClient(service, registered.clientId, flow.redirectUri, registered.clientSecret, deps.now(), {
          dropped: (old) => revokeDropped(service, old.clientId, old.tokens),
        });
        if (kept === 'busy') { unkept(); return refuse('oauth-busy'); }
        if (kept === 'unmeasured') { unkept(); return refuse('service-unmeasured', 'the registered client could not be stored'); }
      }
      const saved = await store.saveTokens(service, x.tokens, deps.now());
      if (saved !== 'saved') unkept();
      if (saved === 'busy') return refuse('oauth-busy');
      if (saved === 'no-client') return refuse('oauth-exchange-refused', 'the registered client was removed during the exchange');
      if (saved === 'unmeasured') return refuse('service-unmeasured', 'the tokens could not be stored');
      return { ok: true, catalog: await fetchCatalog(service, deps.now()) };
    } finally {
      inFlight.delete(service);
    }
  };

  /** A sign-in's start, run while the service is starting (`begin` holds it): discovers, registers when the stored client's
   *  redirect differs, keeps the pending flow, and answers the authorization URL. */
  const beginStarted = async (service: PassthroughService, mode: PendingFlow['mode'], consoleSession: string, redirectUri: string):
    Promise<{ ok: true; authorizeUrl: string } | OAuthSessionRefusal> => {
    const m = await metaFor(service, true);
    if (!m.ok) return m;
    const held = store.client(service);
    if (held.kind === 'unreadable') return refuse('service-unmeasured', held.detail);
    // The stored client serves this redirect; else a pending flow of this service already registered one for it (a later press
    // of Sign in, once this one's flow is stored); else a new registration, held on the flow until its exchange succeeds and
    // never stored here.
    let clientId: string;
    let registered: HeldFlow['registered'] = null;
    if (held.kind === 'read' && held.redirectUri === redirectUri) {
      clientId = held.clientId;
    } else {
      registered = [...flows.values()].find((f) => f.service === service && f.redirectUri === redirectUri && f.registered !== null)?.registered ?? null;
      if (registered === null) {
        const reg = await http.register(m.meta, registrationBody(redirectUri));
        if (!reg.ok) return refuse(reg.word, reg.detail);
        registered = { clientId: reg.clientId, clientSecret: reg.clientSecret };
      }
      clientId = registered.clientId;
    }
    // A finish or a sign-out that began while this sign-in registered: checked again, as the doors see it.
    if (inFlight.has(service)) return refuse('oauth-busy');
    const { verifier, challenge } = pkcePair(deps.random(VERIFIER_OCTETS), deps.sha256);
    const state = hex(deps.random(STATE_OCTETS));
    dropFlowsOf(service);
    flows.set(state, { service, state, verifier, consoleSession, mode, redirectUri, at: deps.now(), used: false, registered });
    while (flows.size > MAX_PENDING_FLOWS) flows.delete(flows.keys().next().value!);
    return { ok: true, authorizeUrl: authorizeUrl(m.meta, clientId, redirectUri, challenge, state, rowOf(service).mcpUrl) };
  };

  return {
    mcp,
    has,
    services: () => (Object.keys(rows) as PassthroughService[]).filter((s) => rows[s] !== undefined),
    rowOf,
    view: (service) => store.view(service),
    catalog: (service) => store.catalog(service),
    refresherFor,
    access,
    fetchCatalog,
    liveCatalog,
    catalogFailed: () => Object.fromEntries([...catalogFailed].map(([s, f]) => [s, { ...f }])),
    callTool: (service, remoteName, args, now) => {
      const row = rowOf(service);
      return withAccess(service, now, (token, signal) => mcp.callTool(row, token, remoteName, args, signal));
    },
    check: (service) => (inFlight.has(service) ? Promise.resolve(refuse('oauth-busy')) : fetchCatalog(service, deps.now())),

    async begin(service, mode, consoleSession, origin) {
      let redirectUri = PASTE_REDIRECT_URI;
      if (mode === 'callback') {
        if (origin === null) return refuse('origin-unset');
        redirectUri = callbackRedirectUri(origin);
      }
      if (inFlight.has(service) || starting.has(service)) return refuse('oauth-busy');
      // Starting from here, before the first await, until the flow is stored (review 4749 F5, F14): a second press meanwhile
      // answers `oauth-busy`, so nothing registers twice and no press drops the flow another press is still making.
      starting.add(service);
      try {
        return await beginStarted(service, mode, consoleSession, redirectUri);
      } finally {
        starting.delete(service);
      }
    },

    async finishCallback(q, consoleSession) {
      // The callback door serves every service: the flow its state names says which, and the mode must be the callback's.
      const service = q.state === undefined ? '' : flows.get(q.state)?.service ?? '';
      const v = callbackVerdict(flows, { mode: 'callback', service }, q, consoleSession, deps.now());
      if (!v.ok) return refuse(v.word);
      return exchange(v.flow, v.code);
    },

    async finishPaste(service, pasted, consoleSession) {
      const q = pastedCallback(pasted);
      if (q === null) return refuse('bad-request', "the pasted address is not the sign-in's loopback address with its query");
      const v = callbackVerdict(flows, { mode: 'paste', service }, q, consoleSession, deps.now());
      if (!v.ok) return refuse(v.word);
      return exchange(v.flow, v.code);
    },

    async signOut(service) {
      // In flight from the first await to the last, as an exchange is: a finish meanwhile answers `oauth-busy`, never saves
      // tokens the removal below would wipe after the operator saw them signed in.
      if (inFlight.has(service)) return refuse('oauth-busy');
      inFlight.add(service);
      try {
        // Best effort, the refresh token first (revoking it usually ends the grant and its access tokens), then the access token
        // while one still lives. A refresh is never made for it. Each value goes to the revocation endpoint and nowhere else. The
        // tokens are read on the service's chain, and removed on it after the revocation (final review M9): a refresh racing
        // the sign-out has its rotated token revoked, never the spent one.
        const revoked: SignOutAnswer['revoked'] = { refresh: 'skipped', access: 'skipped' };
        const client = store.client(service);
        if (client.kind === 'unreadable') {
          revoked.refresh = 'unmeasured';
          revoked.access = 'unmeasured';
        }
        const out = await store.signOut(service, client.kind !== 'read' ? undefined : {
          now: deps.now(),
          act: async ({ refresh, access }) => {
            if (refresh.state === 'unreadable' || refresh.state === 'not-bound') revoked.refresh = 'unmeasured';
            if (access.state === 'unmeasured') revoked.access = 'unmeasured';
            if (refresh.state !== 'value' && access.state !== 'value') return;
            const m = await metaFor(service, false);
            if (refresh.state === 'value') revoked.refresh = m.ok ? await http.revoke(m.meta, client.clientId, refresh.value) : 'failed';
            if (access.state === 'value') revoked.access = m.ok ? await http.revoke(m.meta, client.clientId, access.value) : 'failed';
          },
        });
        dropFlowsOf(service);
        if (out === 'busy') return refuse('oauth-busy');
        if (out === 'unmeasured') return refuse('service-unmeasured', 'a slot of the sign-in could not be removed');
        metas.delete(service);
        // The MCP session made under this sign-in goes with it (M4), and so does a held-back live catalog fetch.
        mcp.forget(rowOf(service));
        sessionToken.delete(service);
        catalogFailed.delete(service);
        return { ok: true, signedOut: out === 'signed-out', revoked };
      } finally {
        inFlight.delete(service);
      }
    },
  };
}
