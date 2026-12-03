// Kit W5, Task 6: the console sign-in doors (`server/src/kit/oauthRoutes.ts`), through the real doors and the real account gate,
// against the loopback OAuth and MCP fixture servers (nothing reaches a real service). Each rule has a case that goes red
// without it: a full callback sign-in and a full paste sign-in store the slots and the catalog; Review Focus 2's four refusals
// (unknown, expired, used, another console session's) make no exchange and write no slot; a flow finishes only at its own door;
// Review Focus 5 (a new server instance refuses the old state and leaves a stored sign-in as it was); the gate's refusals
// (`auth-off` dark on every door, `step-up-required` on the sign-in alone); one sign-in per service at a time (`oauth-busy`);
// `origin-unset` for the callback mode; sign-out removes every slot; and a scan of every answer, every console line and every
// row of the coordination database finds no fixture code, verifier or token, and no pasted address.
import { createHash, randomBytes } from 'node:crypto';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccountGate } from '../src/accounts/gate.js';
import { parseCookies, SESSION_COOKIE } from '../src/auth/cookie.js';
import { openCoordDb } from '../src/coord/db.js';
import { readServerSecretMeta } from '../src/coord/ledgersSecrets.js';
import { FLOW_LIFE_MS, PASTE_REDIRECT_URI } from '../src/kit/oauthPolicy.js';
import { oauthHttp } from '../src/kit/oauthHttp.js';
import { mcpRemote } from '../src/kit/mcpRemote.js';
import { OAuthStore, oauthSlotsOf } from '../src/kit/oauthStore.js';
import { oauthSession, type OAuthSession } from '../src/kit/oauthSession.js';
import { registerKitOAuthRoutes, type KitOAuthHomes } from '../src/kit/oauthRoutes.js';
import { refuseRoute } from '../src/refuse.js';
import { buildServer } from '../src/server.js';
import type { KitServicesAnswer } from '../../shared/kit.js';
import { start as startOAuth, type OAuthFixture } from './fixtures/oauthFixtureServer.js';
import { start as startMcp, type McpFixture } from './fixtures/mcpFixtureServer.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const CONSOLE = 'http://127.0.0.1:7788';
const COOKIE_A = `${SESSION_COOKIE}=session-token-a`;
const COOKIE_B = `${SESSION_COOKIE}=session-token-b`;
const SLOTS = oauthSlotsOf('atlassian');
const ATLASSIAN_HOST = 'mcp.atlassian.com';

// Every answer body, location header and console line of the file, scanned in `afterEach` for each fixture value.
let seen: string[] = [];
let lines: string[] = [];
let pasted: string[] = [];
let oauth: OAuthFixture;
let mcp: McpFixture;
let apps: FastifyInstance[] = [];
let dbs: DatabaseSync[] = [];

interface World { ccrcDir: string; db: DatabaseSync }
const world = (): World => {
  const ccrcDir = path.join(mkTmp('ccrc-kit-oauth-routes-'), '.ccrc');
  const db = openCoordDb(path.join(ccrcDir, 'coord.db'));
  dbs.push(db);
  return { ccrcDir, db };
};

interface Rig {
  app: FastifyInstance;
  session: OAuthSession;
  w: World;
  advance(ms: number): void;
  /** Session tokens (cookie values) that have stepped up. */
  steppedUp: Set<string>;
  get(url: string, cookie?: string): Promise<{ status: number; json: Record<string, unknown>; location: string | undefined }>;
  post(url: string, body?: unknown, cookie?: string): Promise<{ status: number; json: Record<string, unknown> }>;
}

function rig(o: { w?: World; enabled?: boolean; origin?: string | null; homes?: KitOAuthHomes; deadlineMs?: number } = {}): Rig {
  const w = o.w ?? world();
  let offset = 0;
  const rows = { atlassian: { mcpUrl: mcp.mcpUrl, issuer: oauth.issuer } };
  const session = oauthSession({
    store: new OAuthStore({ ccrcDir: w.ccrcDir, db: w.db, register: () => 'masked', rows }),
    http: oauthHttp(fetch, o.deadlineMs ?? 3_000), mcp: mcpRemote(fetch, 3_000), rows,
    random: (n) => new Uint8Array(randomBytes(n)), sha256: (s) => new Uint8Array(createHash('sha256').update(s).digest()),
    now: () => Date.now() + offset,
  });
  const steppedUp = new Set<string>();
  const gate = createAccountGate({
    enabled: o.enabled ?? true, origin: CONSOLE,
    sessionAuth: (req) => (parseCookies(req.headers.cookie).get(SESSION_COOKIE) !== undefined
      ? { allow: true, verdict: 'ok', reason: 'session', device: 'device-a' }
      : { allow: false, verdict: 'no-session', reason: 'refused', device: null }),
    fleetState: () => ({ ccdVerbs: [] }),
    stepUp: {
      requireRecentAssertion: () => (req, reply) => {
        const t = parseCookies(req.headers.cookie).get(SESSION_COOKIE);
        if (t !== undefined && steppedUp.has(t)) return false;
        void refuseRoute(reply, 'step-up-required');
        return true;
      },
    },
  });
  const app = Fastify({ logger: false });
  registerKitOAuthRoutes(app, {
    gate, session: () => session, origin: () => (o.origin === undefined ? CONSOLE : o.origin),
    homes: o.homes ?? (async () => null),
  });
  apps.push(app);
  const record = (body: string, location?: string): void => { seen.push(body); if (location !== undefined) seen.push(location); };
  return {
    app, session, w, steppedUp,
    advance: (ms) => { offset += ms; },
    async get(url, cookie = COOKIE_A) {
      const res = await app.inject({ method: 'GET', url, headers: { cookie } });
      const location = typeof res.headers.location === 'string' ? res.headers.location : undefined;
      record(res.body, location);
      return { status: res.statusCode, json: res.body === '' ? {} : (res.json() as Record<string, unknown>), location };
    },
    async post(url, body, cookie = COOKIE_A) {
      const res = await app.inject({
        method: 'POST', url, headers: { cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
      });
      record(res.body);
      return { status: res.statusCode, json: res.json() as Record<string, unknown> };
    },
  };
}

/** Plays the browser at the authorization endpoint: the address it would land on, with the code and the state. */
async function authorize(authorizeUrl: string): Promise<URL> {
  const res = await fetch(authorizeUrl, { redirect: 'manual' });
  const location = res.headers.get('location');
  if (location === null) throw new Error(`the fixture answered ${res.status} with no redirect`);
  return new URL(location);
}

async function begin(r: Rig, mode: 'callback' | 'paste', cookie = COOKIE_A): Promise<string> {
  r.steppedUp.add(cookie.slice(cookie.indexOf('=') + 1));
  const res = await r.post('/api/kit/services/atlassian/sign-in', { mode }, cookie);
  expect(res.status, JSON.stringify(res.json)).toBe(200);
  expect(Object.keys(res.json).sort()).toEqual(['authorizeUrl', 'ok']);
  return res.json['authorizeUrl'] as string;
}

/** The callback door's path for an address the browser landed on. */
const callbackPath = (landed: URL): string => `${landed.pathname}${landed.search}`;

async function signInByCallback(r: Rig, cookie = COOKIE_A): Promise<void> {
  const landed = await authorize(await begin(r, 'callback', cookie));
  expect(`${landed.origin}${landed.pathname}`).toBe(`${CONSOLE}/api/kit/oauth/callback`);
  const res = await r.get(callbackPath(landed), cookie);
  expect(res.status).toBe(303);
  expect(res.location).toBe('/kit?signin=signed-in');
}

const tokenCalls = (): number => oauth.requests.filter((q) => q.path === '/token').length;
const slotHeld = (w: World, slot: string): boolean => readServerSecretMeta(w.ccrcDir, slot) !== null;
const services = async (r: Rig): Promise<KitServicesAnswer> => (await r.get('/api/kit/services')).json as unknown as KitServicesAnswer;
const atlassianOf = (a: KitServicesAnswer) => a.services.find((s) => s.service === 'atlassian')!;

/** Every row of every table of a coordination database, as text. */
const dbText = (db: DatabaseSync): string => {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
  return tables.map((t) => JSON.stringify(db.prepare(`SELECT * FROM "${t.name}"`).all())).join('\n');
};

beforeEach(async () => {
  seen = [];
  lines = [];
  pasted = [];
  apps = [];
  dbs = [];
  for (const m of ['log', 'warn', 'error', 'info', 'debug'] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
  }
  oauth = await startOAuth();
  mcp = await startMcp({ acceptToken: (t) => oauth.accessLive(t) });
});

afterEach(async () => {
  vi.restoreAllMocks();
  const secrets = [...oauth.secrets(), ...pasted];
  const texts = [...seen, ...lines, ...dbs.map(dbText)];
  for (const t of texts) for (const s of secrets) expect(t.includes(s), `a fixture value reached an answer, a line or a row: ${s.slice(0, 16)}`).toBe(false);
  for (const a of apps) await a.close();
  await oauth.close();
  await mcp.close();
});

describe('a full sign-in', () => {
  it('callback mode: discovers, registers, exchanges, stores the slots and the catalog, and answers a 303 to the Kit page', async () => {
    const r = rig();
    const before = atlassianOf(await services(r));
    expect(before.state).toBe('signed-out');
    await signInByCallback(r);
    expect(slotHeld(r.w, SLOTS.access)).toBe(true);
    expect(slotHeld(r.w, SLOTS.refresh)).toBe(true);
    const after = atlassianOf(await services(r));
    expect(after).toMatchObject({ service: 'atlassian', host: ATLASSIAN_HOST, adapter: 'atlassian', state: 'signed-in', tools: 3, dropped: 0 });
    // The registration named the console's callback, and the exchange presented the flow's verifier (the fixture checks S256).
    const reg = JSON.parse(oauth.requests.find((q) => q.path === '/register')!.body) as { redirect_uris: string[] };
    expect(reg.redirect_uris).toEqual([`${CONSOLE}/api/kit/oauth/callback`]);
    expect(tokenCalls()).toBe(1);
    expect(oauth.secrets().length).toBeGreaterThan(0);
  });

  it('paste mode: the loopback redirect, the pasted address finished at the paste door, the same exchange', async () => {
    const r = rig();
    const landed = await authorize(await begin(r, 'paste'));
    expect(`${landed.origin}${landed.pathname}`).toBe(PASTE_REDIRECT_URI);
    pasted.push(landed.toString());
    const res = await r.post('/api/kit/services/atlassian/sign-in/code', { url: `  ${landed.toString()}  ` });
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(res.json).toMatchObject({ ok: true, state: 'signed-in', catalog: { ok: true, tools: 3, dropped: 0 } });
    expect(slotHeld(r.w, SLOTS.access)).toBe(true);
    expect(atlassianOf(await services(r)).state).toBe('signed-in');
  });

  it('Check again refreshes the catalog through the held access', async () => {
    const r = rig();
    await signInByCallback(r);
    mcp.set({ toolCount: 5 });
    const res = await r.post('/api/kit/services/atlassian/check', undefined, COOKIE_B);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(res.json).toEqual({ ok: true, tools: 5, dropped: 0 });
    expect(atlassianOf(await services(r)).tools).toBe(5);
  });
});

describe("Review Focus 2: a callback the server cannot use makes no exchange and writes no slot", () => {
  const refusedAt = async (r: Rig, path: string, cookie: string, word: string): Promise<void> => {
    const calls = tokenCalls();
    const res = await r.get(path, cookie);
    expect(res.status).toBe(303);
    expect(res.location).toBe(`/kit?signin=${word}`);
    expect(tokenCalls(), 'an exchange was made').toBe(calls);
  };

  it('an unknown state', async () => {
    const r = rig();
    await begin(r, 'callback');
    await refusedAt(r, '/api/kit/oauth/callback?state=no-such-state&code=some-code', COOKIE_A, 'oauth-state-unknown');
    expect(slotHeld(r.w, SLOTS.access)).toBe(false);
  });

  it('an expired flow', async () => {
    const r = rig();
    const landed = await authorize(await begin(r, 'callback'));
    r.advance(FLOW_LIFE_MS + 1);
    await refusedAt(r, callbackPath(landed), COOKIE_A, 'oauth-state-expired');
    expect(slotHeld(r.w, SLOTS.access)).toBe(false);
  });

  it('a flow already used: the replay of a finished callback', async () => {
    const r = rig();
    const landed = await authorize(await begin(r, 'callback'));
    expect((await r.get(callbackPath(landed))).location).toBe('/kit?signin=signed-in');
    await refusedAt(r, callbackPath(landed), COOKIE_A, 'oauth-state-used');
  });

  it("another console session's flow, which stays good for its own session", async () => {
    const r = rig();
    const landed = await authorize(await begin(r, 'callback', COOKIE_A));
    await refusedAt(r, callbackPath(landed), COOKIE_B, 'oauth-state-foreign');
    expect(slotHeld(r.w, SLOTS.access)).toBe(false);
    expect((await r.get(callbackPath(landed), COOKIE_A)).location).toBe('/kit?signin=signed-in');
  });

  it('the provider denied: oauth-denied, no exchange', async () => {
    const r = rig();
    oauth.set({ modes: { authorize: 'deny' } });
    const landed = await authorize(await begin(r, 'callback'));
    await refusedAt(r, callbackPath(landed), COOKIE_A, 'oauth-denied');
  });
});

describe('a flow finishes only at its own door', () => {
  it("the paste door refuses a callback flow's state, and the callback door a paste flow's", async () => {
    const r = rig();
    const cbState = new URL(await begin(r, 'callback')).searchParams.get('state')!;
    const forged = new URL(PASTE_REDIRECT_URI);
    forged.searchParams.set('code', 'forged-code');
    forged.searchParams.set('state', cbState);
    const res = await r.post('/api/kit/services/atlassian/sign-in/code', { url: forged.toString() });
    expect(res.status).toBe(400);
    expect(res.json['error']).toBe('oauth-state-unknown');

    const landed = await authorize(await begin(r, 'paste'));
    pasted.push(landed.toString());
    const cb = await r.get(`/api/kit/oauth/callback${landed.search}`);
    expect(cb.location).toBe('/kit?signin=oauth-state-unknown');
    expect(tokenCalls()).toBe(0);
  });

  it('the paste door refuses an address that is not the loopback redirect, and never echoes it', async () => {
    const r = rig();
    const landed = await authorize(await begin(r, 'callback'));
    pasted.push(landed.toString());
    const res = await r.post('/api/kit/services/atlassian/sign-in/code', { url: landed.toString() });
    expect(res.status).toBe(400);
    expect(res.json['error']).toBe('bad-request');
    expect(tokenCalls()).toBe(0);
  });

  it('a pasted body that is not JSON is refused with a fixed word, quoting nothing of it', async () => {
    const r = rig();
    const landed = await authorize(await begin(r, 'paste'));
    pasted.push(landed.toString());
    const res = await r.app.inject({
      method: 'POST', url: '/api/kit/services/atlassian/sign-in/code',
      headers: { cookie: COOKIE_A, 'content-type': 'application/json' }, payload: `{"url": "${landed.toString()}`,
    });
    seen.push(res.body);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ ok: false, error: 'bad-request' });
  });
});

describe('Review Focus 5: the server restarts between Sign in and the callback', () => {
  it('a new server instance refuses the old state, and a stored sign-in is untouched', async () => {
    const first = rig();
    await signInByCallback(first);
    const landed = await authorize(await begin(first, 'callback'));
    const second = rig({ w: first.w });
    const res = await second.get(callbackPath(landed));
    expect(res.location).toBe('/kit?signin=oauth-state-unknown');
    expect(tokenCalls()).toBe(1);
    expect(atlassianOf(await services(second))).toMatchObject({ state: 'signed-in', tools: 3 });
  });
});

describe('the gate', () => {
  const doors: Array<['GET' | 'POST', string, unknown]> = [
    ['GET', '/api/kit/services', undefined],
    ['POST', '/api/kit/services/atlassian/sign-in', { mode: 'paste' }],
    ['GET', '/api/kit/oauth/callback?state=s&code=c', undefined],
    ['POST', '/api/kit/services/atlassian/sign-in/code', { url: PASTE_REDIRECT_URI }],
    ['POST', '/api/kit/services/atlassian/check', undefined],
    ['POST', '/api/kit/services/atlassian/sign-out', undefined],
  ];

  const CALLBACK = '/api/kit/oauth/callback?state=s&code=c';

  it('every door refuses auth-off while sign-in is dark, before it acts; the callback as its 303 with the word (final review M8)', async () => {
    const r = rig({ enabled: false });
    for (const [method, url, body] of doors) {
      const res = method === 'GET' ? await r.get(url) : await r.post(url, body);
      if (url === CALLBACK) {
        // The browser lands on the Kit page with the gate's word, never on a JSON refusal.
        const location = 'location' in res ? res.location : undefined;
        expect({ status: res.status, location, json: res.json }, url).toEqual({ status: 303, location: '/kit?signin=auth-off', json: {} });
        continue;
      }
      expect(res.status, url).toBe(501);
      expect(res.json['error'], url).toBe('auth-off');
    }
    expect(oauth.requests).toEqual([]);
  });

  it('every door refuses a caller with no session; the callback as its 303 with the word (final review M8)', async () => {
    const r = rig();
    for (const [method, url, body] of doors) {
      const res = method === 'GET' ? await r.get(url, 'other=1') : await r.post(url, body, 'other=1');
      if (url === CALLBACK) {
        const location = 'location' in res ? res.location : undefined;
        expect({ status: res.status, location }, url).toEqual({ status: 303, location: '/kit?signin=unauthenticated' });
        continue;
      }
      expect(res.status, url).toBe(401);
    }
  });

  it("the callback's refused gate still marks the answer no-store, and exchanges nothing", async () => {
    const r = rig({ enabled: false });
    const res = await r.app.inject({ method: 'GET', url: CALLBACK, headers: { cookie: COOKIE_A } });
    seen.push(res.body);
    expect(res.statusCode).toBe(303);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-type'] ?? '').not.toContain('json');
    expect(oauth.requests).toEqual([]);
  });

  it('sign-in asks the step-up; check, sign-out and the reads do not', async () => {
    const r = rig();
    const res = await r.post('/api/kit/services/atlassian/sign-in', { mode: 'paste' });
    expect(res.status).toBe(403);
    expect(res.json['error']).toBe('step-up-required');
    expect(oauth.requests).toEqual([]);
    expect((await r.get('/api/kit/services')).status).toBe(200);
    expect((await r.post('/api/kit/services/atlassian/check')).json['error']).toBe('service-signed-out');
    expect((await r.post('/api/kit/services/atlassian/sign-out')).status).toBe(200);
  });
});

describe('the doors refuse what they cannot serve', () => {
  it('a service with no passthrough row: kit-service-unknown', async () => {
    const r = rig();
    for (const service of ['linear', 'figma', 'nope', '__proto__']) {
      const res = await r.post(`/api/kit/services/${service}/check`);
      expect(res.status, service).toBe(404);
      expect(res.json['error'], service).toBe('kit-service-unknown');
    }
  });

  it('a body with no mode: bad-request', async () => {
    const r = rig();
    r.steppedUp.add('session-token-a');
    const res = await r.post('/api/kit/services/atlassian/sign-in', { mode: 'other' });
    expect(res.status).toBe(400);
    expect(res.json['error']).toBe('bad-request');
  });

  it('the callback mode with no CCRC_ORIGIN: origin-unset; the paste mode still begins', async () => {
    const r = rig({ origin: null });
    r.steppedUp.add('session-token-a');
    const res = await r.post('/api/kit/services/atlassian/sign-in', { mode: 'callback' });
    expect(res.status).toBe(409);
    expect(res.json['error']).toBe('origin-unset');
    expect((await r.post('/api/kit/services/atlassian/sign-in', { mode: 'paste' })).status).toBe(200);
  });

  it('metadata the service refuses: oauth-metadata-refused, nothing registered', async () => {
    const r = rig();
    oauth.set({ metadataOverride: { code_challenge_methods_supported: ['plain'] } });
    r.steppedUp.add('session-token-a');
    const res = await r.post('/api/kit/services/atlassian/sign-in', { mode: 'paste' });
    expect(res.status).toBe(502);
    expect(res.json['error']).toBe('oauth-metadata-refused');
    expect(oauth.requests.filter((q) => q.path === '/register')).toEqual([]);
  });
});

describe('one sign-in per service at a time', () => {
  it('oauth-busy while an exchange is in flight, and only then', async () => {
    const r = rig({ deadlineMs: 1_500 });
    const landed = await authorize(await begin(r, 'callback'));
    oauth.set({ modes: { token: 'stall' } });
    const finishing = r.get(callbackPath(landed));
    for (let i = 0; i < 200 && tokenCalls() === 0; i++) await new Promise((res) => setTimeout(res, 10));
    expect(tokenCalls()).toBe(1);
    expect((await r.post('/api/kit/services/atlassian/sign-in', { mode: 'callback' })).json['error']).toBe('oauth-busy');
    expect((await r.post('/api/kit/services/atlassian/sign-out')).json['error']).toBe('oauth-busy');
    expect((await finishing).location).toBe('/kit?signin=oauth-exchange-refused');
    oauth.set({ modes: { token: 'ok' } });
    expect((await r.post('/api/kit/services/atlassian/sign-in', { mode: 'callback' })).status).toBe(200);
  });

  it("a new sign-in replaces the service's older pending flow, whose state then reads unknown", async () => {
    const r = rig();
    const older = await authorize(await begin(r, 'callback'));
    await begin(r, 'callback');
    expect((await r.get(callbackPath(older))).location).toBe('/kit?signin=oauth-state-unknown');
  });
});

describe('sign-out', () => {
  it('revokes the refresh token, then the access token, best effort, then removes every slot and the row', async () => {
    oauth.set({ clientSecret: true });
    const r = rig();
    await signInByCallback(r);
    expect(slotHeld(r.w, SLOTS.clientSecret)).toBe(true);
    const access = oauth.secrets().filter((s) => s.startsWith('fixture-access-')).at(-1)!;
    const refresh = oauth.secrets().filter((s) => s.startsWith('fixture-refresh-')).at(-1)!;
    expect(oauth.accessLive(access)).toBe(true);
    const res = await r.post('/api/kit/services/atlassian/sign-out', undefined, COOKIE_B);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(res.json).toEqual({ ok: true, signedOut: true, revoked: { refresh: 'revoked', access: 'revoked' } });
    // The fixture recorded both revocations, the refresh token's first, each sent with the registered client's id.
    const revocations = oauth.requests.filter((q) => q.path === '/revoke').map((q) => new URLSearchParams(q.body));
    expect(revocations.map((f) => f.get('token') === refresh ? 'refresh' : f.get('token') === access ? 'access' : 'other'))
      .toEqual(['refresh', 'access']);
    const clientId = oauth.requests.find((q) => q.path === '/authorize')!.query['client_id'];
    for (const f of revocations) expect(f.get('client_id')).toBe(clientId);
    expect(oauth.accessLive(access)).toBe(false);
    for (const slot of Object.values(SLOTS)) expect(slotHeld(r.w, slot), slot).toBe(false);
    expect(r.w.db.prepare('SELECT COUNT(*) AS n FROM kit_service_sign_ins').get()).toEqual({ n: 0 });
    expect(atlassianOf(await services(r)).state).toBe('signed-out');
  });

  it('a revocation that fails still signs out', async () => {
    const r = rig();
    await signInByCallback(r);
    oauth.set({ modes: { revoke: 'refuse' } });
    const res = await r.post('/api/kit/services/atlassian/sign-out');
    expect(res.json).toEqual({ ok: true, signedOut: true, revoked: { refresh: 'failed', access: 'failed' } });
    expect(slotHeld(r.w, SLOTS.access)).toBe(false);
  });
});

describe('GET /api/kit/services', () => {
  it("lists every remote service with its host, adapter and the homes' fallback line", async () => {
    const homes: KitOAuthHomes = async () => [
      { mcpSignIns: { state: 'read', hosts: [ATLASSIAN_HOST] } },
      { mcpSignIns: { state: 'read', hosts: [] } },
      {},
      { mcpSignIns: { state: 'unreadable', hosts: [] } },
    ];
    const r = rig({ homes });
    const a = await services(r);
    expect(a.v).toBe(1);
    expect(a.services.map((s) => [s.service, s.host, s.adapter])).toEqual([
      ['atlassian', ATLASSIAN_HOST, 'atlassian'], ['figma', 'mcp.figma.com', null],
    ]);
    expect(a.services.map((s) => s.homes)).toEqual([{ n: 1, m: 4, unmeasured: 2 }, { n: 0, m: 4, unmeasured: 2 }]);
    expect(a.services[1]).toMatchObject({ state: 'signed-out', tools: null, dropped: 0 });
  });

  it('homes is null when no census was read', async () => {
    const r = rig();
    expect((await services(r)).services.every((s) => s.homes === null)).toBe(true);
  });
});

describe('the server registers the doors behind its one account gate', () => {
  it('dark by default: every door answers auth-off, the callback as its 303 to the Kit page with the word', async () => {
    const app = await buildServer(testDeps());
    apps.push(app);
    for (const [method, url] of [['GET', '/api/kit/services'], ['POST', '/api/kit/services/atlassian/sign-in'],
      ['POST', '/api/kit/services/atlassian/sign-in/code'],
      ['POST', '/api/kit/services/atlassian/check'], ['POST', '/api/kit/services/atlassian/sign-out']] as const) {
      const res = await app.inject({ method, url });
      expect(res.statusCode, url).toBe(501);
      expect((res.json() as { error: string }).error, url).toBe('auth-off');
    }
    const cb = await app.inject({ method: 'GET', url: '/api/kit/oauth/callback' });
    expect({ status: cb.statusCode, location: cb.headers.location }).toEqual({ status: 303, location: '/kit?signin=auth-off' });
  });
});
