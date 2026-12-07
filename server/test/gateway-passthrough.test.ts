// Kit W5, Task 7 (plan docs/superpowers/plans/2026-12-02-kit-w5-oauth.md): the gateway's passthrough to a remote OAuth MCP service
// (`server/src/kit/gatewayRoutes.ts` over `gatewayVerdict.ts`). Two rigs, nothing reaching a real service:
// - THROUGH `buildServer` (the Linear proxy rig's fixture HOME and registry, the real sign-in composition, the real one answer
//   hook): the server's MCP client is pointed at the loopback MCP fixture by a `fetch` stand-in that sends the passthrough row's
//   public URL there, and the sign-in is seeded into the store the server reads. The answer hook's masking is checked here.
// - THE DOORS ALONE, over a sign-in composition built on the loopback OAuth and MCP fixtures: a real paste sign-in, a real
//   refresh. The retry, the catalog's freshness and the remote error's detail are checked here, where no answer hook stands.
// Every case scans every answer body and every console line for every fixture token, the launch credential and the planted
// token-shaped strings; the MCP fixture's recorded requests are scanned for the planted input string.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance, type LightMyRequestResponse } from 'fastify';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GATEWAY_SERVICES, GATEWAY_TOOLS, LAUNCH_CREDENTIAL_HEADER, type GatewayWord } from '../../shared/gateway.js';
import type { KitEntry } from '../../shared/kit.js';
import { KIT_GATEWAY_LANE, KIT_GATEWAY_OAUTH_LANE } from '../../shared/lane-arm.js';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import { openCoordDb } from '../src/coord/db.js';
import { redactShapedCount } from '../src/coord/redact.js';
import { CoordStore } from '../src/coord/store.js';
import { SHAPE_ONLY_MASKER, SecretMasker } from '../src/accounts/mask.js';
import type { MeasuredRead } from '../src/io.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { registerGatewayRoutes, type GatewayShadowRing } from '../src/kit/gatewayRoutes.js';
import { mcpRemote } from '../src/kit/mcpRemote.js';
import { oauthHttp } from '../src/kit/oauthHttp.js';
import { CATALOG_RETRY_AFTER_MS, PASTE_REDIRECT_URI, catalogOf } from '../src/kit/oauthPolicy.js';
import { oauthSession, type OAuthSession } from '../src/kit/oauthSession.js';
import { OAuthStore, passthroughRowsOf } from '../src/kit/oauthStore.js';
import { start as startOAuth, type OAuthFixture } from './fixtures/oauthFixtureServer.js';
import { start as startMcp, type McpFixture } from './fixtures/mcpFixtureServer.js';
import { PROXY_TOKEN, SESSION, proxyRig, type ProxyRig } from './linearProxyRig.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const sha = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');
/** A fixture launch credential, distinctive so a leak is found by a plain search. */
const CRED = 'fixture-launch-cred-Pt7Hq2Wd5Ns8';
const HAND = 'hand-0123456789ab';
const UUID = `u-${SESSION}`;
/** Token-shaped strings planted in a remote answer and in a call's input (the egress profile's generic shape). */
const SHAPED_OUT = `sk-${'Q1w2E3r4T5y6U7i8'.repeat(3)}`;
const SHAPED_IN = `sk-${'P0o9I8u7Y6t5R4e3'.repeat(3)}`;
/** A word only a call's input carries, and one only a remote answer carries: the record must hold neither. */
const INPUT_WORD = 'fixture-input-word-Hk4';
const CONTENT_WORD = 'fixture-content-word-Jm8';

const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const LINEAR: KitEntry = { name: 'ccrc-linear', version: 'builtin', builtin: false };
const ATL: KitEntry = { name: GATEWAY_SERVICES.atlassian.package, version: 'builtin', builtin: false };
const entriesText = (entries: readonly KitEntry[]): string => entries.map((e) => `${e.name}=${e.version}`).join(',');
const pinLine = (entries: readonly KitEntry[]): string =>
  `v=1 mode=live role=worker digest=${kitDigestOf(entries)} entries=${entriesText(entries)} ccrc=- at=1764633600 record=ok\n`;
const recordLine = (entries?: readonly KitEntry[]): string =>
  `v=1 digest=${sha(CRED)} at=1764633600${entries === undefined ? '' : ` entries=${entriesText(entries)}`}\n`;

const fleetBody = (tool: string, input: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ byId: SESSION, byUuid: UUID, service: 'atlassian', tool, input });
const handBody = (tool: string, input: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ byId: HAND, service: 'atlassian', tool, input });
const json = (res: LightMyRequestResponse): Record<string, any> => res.json() as Record<string, any>;
const expectWord = (res: LightMyRequestResponse, word: string): void => {
  expect({ status: res.statusCode, error: json(res)['error'] }, res.body).toEqual({ status: REFUSAL_STATUS[word as GatewayWord], error: word });
};

// ─── The scan: every answer, every console line ────────────────────────────────────────────────────────────────────

let seen: string[] = [];
let lines: string[] = [];
let secrets: () => string[] = () => [];
let mcpFx: McpFixture | null = null;
let oauthFx: OAuthFixture | null = null;
const closers: (() => Promise<void>)[] = [];

beforeEach(() => {
  seen = [];
  lines = [];
  secrets = () => [];
  for (const m of ['log', 'warn', 'error', 'info', 'debug'] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
  }
});

afterEach(async () => {
  vi.restoreAllMocks();
  const all = [CRED, SHAPED_OUT, SHAPED_IN, ...secrets(), ...(mcpFx?.secrets() ?? []), ...(oauthFx?.secrets() ?? [])];
  for (const s of all) {
    for (const b of seen) expect(b.includes(s), `a fixture value reached an answer: ${s.slice(0, 12)}…`).toBe(false);
    for (const l of lines) expect(l.includes(s), `a fixture value reached a console line: ${s.slice(0, 12)}…`).toBe(false);
  }
  for (const r of mcpFx?.requests ?? []) expect(r.body.includes(SHAPED_IN), 'the planted input reached the service unmasked').toBe(false);
  for (const c of closers.splice(0)) await c();
  mcpFx = null;
  oauthFx = null;
});
afterAll(removeTmpFixtures);

const callsOf = (m: McpFixture, rpc: string) => m.requests.filter((r) => r.rpc === rpc);

// ─── Through buildServer ─────────────────────────────────────────────────────────────────────────────────────────

interface ServerRig {
  r: ProxyRig;
  coord: CoordStore;
  mcp: McpFixture;
  token: string;
  call: (body: Record<string, unknown>) => Promise<LightMyRequestResponse>;
  tools: (body: Record<string, unknown>) => Promise<LightMyRequestResponse>;
  kit: () => Promise<Record<string, any>>;
  pin: (entries: readonly KitEntry[]) => void;
}

async function serverRig(o: { oauthLive?: boolean; linearLive?: boolean; masker?: SecretMasker } = {}): Promise<ServerRig> {
  const token = `fixture-access-${randomUUID()}`;
  secrets = () => [token];
  const mcp = await startMcp({ acceptToken: (t) => t === token, readOnlyTools: ['tool-1'] });
  mcpFx = mcp;
  closers.push(() => mcp.close());
  // The server's MCP client is built over the global fetch at buildServer. FAIL CLOSED (review minor 2): the row's MCP URL goes to
  // the fixture, a loopback URL to the real fetch, and anything else (the row's public issuer included) throws, so no regression
  // can send a request from a test to a real service.
  const real = globalThis.fetch;
  const row = GATEWAY_SERVICES.atlassian;
  vi.spyOn(globalThis, 'fetch').mockImplementation((input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (row.kind === 'passthrough' && url === row.mcpUrl) return real(mcp.mcpUrl, init);
    if (new URL(url).hostname === '127.0.0.1') return real(input, init);
    throw new Error(`a test request to a non-loopback address was refused: ${new URL(url).origin}`);
  });
  const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-gateway-pt-coord-'), '.ccrc', 'coord.db')));
  closers.push(async () => coord.db.close());
  if (o.oauthLive === true) coord.setLaneArm(KIT_GATEWAY_OAUTH_LANE, 'live', 1);
  if (o.linearLive === true) coord.setLaneArm(KIT_GATEWAY_LANE, 'live', 1);
  const r = await proxyRig({ over: { coord, ...(o.masker === undefined ? {} : { masker: o.masker }) } });
  closers.unshift(() => r.close());
  // The sign-in, seeded into the store the server reads (its own coord.db and slots): a client, a token with no expiry, a catalog.
  const store = new OAuthStore({ ccrcDir: r.ccrcDir, db: coord.db, register: () => 'masked', rows: passthroughRowsOf(GATEWAY_SERVICES) });
  expect(await store.saveClient('atlassian', 'fixture-client-a', PASTE_REDIRECT_URI, null, 1)).toBe('saved');
  expect(await store.saveTokens('atlassian', { access: token, refresh: null, expiresAt: null }, 1)).toBe('saved');
  const { tools } = catalogOf('atlassian', [
    { name: 'tool-0', description: 'writes', inputSchema: { type: 'object' }, annotations: null },
    { name: 'tool-1', description: 'reads', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } },
  ]);
  expect(store.saveCatalog('atlassian', tools, 0, 1)).toBe('saved');
  const reg = path.join(r.home, '.cc-sessions');
  const put = (file: string, line: string): void => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, line); };
  put(path.join(reg, `${SESSION}.launchcred`), recordLine());
  // A pin's and a record's entries are in name order (`parseKitEntries`).
  put(path.join(reg, `${SESSION}.kitpin`), pinLine([CCRC, ATL, LINEAR]));
  put(path.join(reg, 'kit', 'run', `${HAND}.launchcred`), recordLine([CCRC, ATL, LINEAR]));
  const inject = (url: string) => async (body: Record<string, unknown>): Promise<LightMyRequestResponse> => {
    const res = await r.app.inject({ method: 'POST', url, headers: { 'x-ccrc-mail-token': PROXY_TOKEN, [LAUNCH_CREDENTIAL_HEADER]: CRED }, payload: body });
    seen.push(res.body);
    return res;
  };
  return {
    r, coord, mcp, token,
    call: inject('/api/gateway/call'),
    tools: inject('/api/gateway/tools'),
    kit: async () => {
      const res = await r.app.inject({ method: 'GET', url: '/api/kit' });
      seen.push(res.body);
      return json(res);
    },
    pin: (entries) => put(path.join(reg, `${SESSION}.kitpin`), pinLine(entries)),
  };
}

describe('through buildServer: a fleet launch whose kit names ccrc-atlassian', () => {
  it("passes in live (the kit-gateway-oauth row, never kit-gateway's) and its call reaches the service with the held token", async () => {
    const g = await serverRig({ oauthLive: true });
    const res = await g.call(fleetBody('atlassian_tool-0', { q: INPUT_WORD }));
    expect(res.statusCode, res.body).toBe(200);
    const body = json(res);
    expect(body['ok']).toBe(true);
    expect(body['mcp']['isError']).toBe(false);
    expect(JSON.parse(body['mcp']['content'][0]['text'])).toEqual({ name: 'tool-0', arguments: { q: INPUT_WORD } });
    const calls = callsOf(g.mcp, 'tools/call');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.headers.authorization).toBe(`Bearer ${g.token}`);
    const kit = await g.kit();
    expect(kit['gatewayOAuth']['counts']).toEqual({ live: { pass: 1 }, shadow: {} });
    expect(kit['gatewayOAuth']['last'].map((x: Record<string, unknown>) => [x['service'], x['tool'], x['lane'], x['outcome']]))
      .toEqual([['atlassian', 'atlassian_tool-0', 'live', 'pass']]);
    // The Linear row's record holds none of it.
    expect(kit['gateway']['last']).toEqual([]);
  });

  it("in shadow records would: pass and the service records no request, though kit-gateway (Linear's row) is live", async () => {
    const g = await serverRig({ linearLive: true });
    const res = await g.call(fleetBody('atlassian_tool-0', { q: INPUT_WORD }));
    expectWord(res, 'gateway-shadow');
    expect(json(res)['would']).toBe('pass');
    expect(g.mcp.requests).toEqual([]);
    const kit = await g.kit();
    expect(kit['gatewayOAuth']['counts']).toEqual({ live: {}, shadow: { pass: 1 } });
  });

  it('an unmeasured lane row reads as shadow, never live: nothing reaches the service', async () => {
    const g = await serverRig({ oauthLive: true });
    const read = g.coord.laneArmSetting.bind(g.coord);
    vi.spyOn(g.coord, 'laneArmSetting').mockImplementation((lane) => (lane === KIT_GATEWAY_OAUTH_LANE ? { kind: 'unreadable', detail: 'fixture: the row could not be read' } : read(lane)));
    const res = await g.call(fleetBody('atlassian_tool-0'));
    expectWord(res, 'gateway-shadow');
    expect(json(res)['would']).toBe('pass');
    expect(g.mcp.requests).toEqual([]);
  });

  it('a launch whose kit does not name it is kit-lacks-service, and nothing reaches the service', async () => {
    const g = await serverRig({ oauthLive: true });
    g.pin([CCRC, LINEAR]);
    expectWord(await g.call(fleetBody('atlassian_tool-1')), 'kit-lacks-service');
    expect(g.mcp.requests).toEqual([]);
  });

  it('a hand launch calling an unmarked tool is hand-write-refused; its read tool passes', async () => {
    const g = await serverRig({ oauthLive: true });
    expectWord(await g.call(handBody('atlassian_tool-0')), 'hand-write-refused');
    expect(g.mcp.requests).toEqual([]);
    expect((await g.call(handBody('atlassian_tool-1'))).statusCode).toBe(200);
    expect(callsOf(g.mcp, 'tools/call')).toHaveLength(1);
  });

  it("a token-shaped string in the service's answer comes back masked by the one answer hook (Review Focus 4)", async () => {
    const g = await serverRig({ oauthLive: true });
    const planted = `here it is: ${SHAPED_OUT} (${CONTENT_WORD})`;
    g.mcp.set({ callText: planted });
    const res = await g.call(fleetBody('atlassian_tool-0'));
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain(SHAPED_OUT);
    // Byte for byte as the server's own masker masks any answer (this rig hands the server no masker of its own, so the server's
    // one hook masks with the shape-only masker).
    const masked = SHAPE_ONLY_MASKER.maskDeep(planted);
    expect(masked).not.toBe(planted);
    expect(json(res)['mcp']['content'][1]['text']).toBe(masked);
  });

  it('a tool that answers its own error is recorded tool-error, a record word: the caller is answered as for any result', async () => {
    const g = await serverRig({ oauthLive: true });
    g.mcp.set({ callIsError: true });
    const res = await g.call(fleetBody('atlassian_tool-0'));
    expect(res.statusCode).toBe(200);
    expect(json(res)['ok']).toBe(true);
    expect(json(res)['mcp']['isError']).toBe(true);
    expect((await g.kit())['gatewayOAuth']['counts']).toEqual({ live: { 'tool-error': 1 }, shadow: {} });
  });

  it("a value the operator registered with the masker, as an input key and as an input value, reaches the service masked (review 4749 F3)", async () => {
    // 31 characters that no shape and no egress-profile rule knows (no run of 32 or more), so only the server's registered-values
    // masker can mask it: this case goes red if the passthrough's masker is not the server's (review 4756 F1, measured).
    const SECRET = 'fixture-registered-value-Wq3Er5';
    expect(SECRET.length).toBe(31);
    for (const text of [SECRET, `as a value: ${SECRET}`]) {
      expect(SHAPE_ONLY_MASKER.maskText(text)).toBe(text);
      expect(redactShapedCount('egress', text).text).toBe(text);
    }
    const mdb = openCoordDb(path.join(mkTmp('ccrc-gateway-pt-mask-'), '.ccrc', 'coord.db'));
    closers.push(async () => mdb.close());
    const masker = new SecretMasker({ db: mdb, token: () => PROXY_TOKEN, log: () => {} });
    expect(masker.ingestSecret('lane-a', SECRET)).toBe('masked');
    const g = await serverRig({ oauthLive: true, masker });
    // Every answer and console line is scanned for it too (the rig set this case's list).
    secrets = ((prev) => () => [...prev(), SECRET])(secrets);
    const res = await g.call(fleetBody('atlassian_tool-0', { [SECRET]: 'as a key', note: `as a value: ${SECRET}` }));
    expect(res.statusCode, res.body).toBe(200);
    const sent = callsOf(g.mcp, 'tools/call')[0]!.body;
    expect(sent).not.toContain(SECRET);
    const args = (JSON.parse(sent) as { params: { arguments: Record<string, string> } }).params.arguments;
    expect(Object.values(args)).toContain('as a key');
    expect(Object.keys(args)).not.toContain(SECRET);
    expect(args['note']).toMatch(/^as a value: /);
    expect(args['note']).not.toBe(`as a value: ${SECRET}`);
  });

  it('the egress profile runs after the answer masker: a header value, URL userinfo, a PEM private-key block and a known-prefix token reach the service masked, as keys and as values (the ruling on F3)', async () => {
    // Every planted value is built from parts and kept short, so no run of it is a shape the answer masker alone would know:
    // only the egress profile masks it.
    const HDR = 'fixtureHdrTok7';
    const PW = 'fixturePw9';
    const PEM_BODY = 'fixturePemBody';
    const PREFIXED = ['lin', 'api', 'fixtureKt3'].join('_');
    const url = new URL('https://host.example.invalid/path');
    url.username = 'fixtureuser';
    url.password = PW;
    const dashes = '-'.repeat(5);
    const pemLine = (edge: string): string => `${dashes}${[edge, 'PRIVATE', 'KEY'].join(' ')}${dashes}`;
    const pem = `${pemLine('BEGIN')}\n${PEM_BODY}\n${pemLine('END')}`;
    const g = await serverRig({ oauthLive: true });
    secrets = ((prev) => () => [...prev(), HDR, PW, PEM_BODY, PREFIXED])(secrets);
    const input = {
      header: `Authorization: Bearer ${HDR}`, link: url.href, key: pem, token: `use ${PREFIXED} here`,
      [`see ${url.href}`]: 'a key with userinfo', [`a ${PREFIXED} key`]: 'a key with a prefixed token',
    };
    const res = await g.call(fleetBody('atlassian_tool-0', input));
    expect(res.statusCode, res.body).toBe(200);
    const sent = callsOf(g.mcp, 'tools/call')[0]!.body;
    expect([HDR, PW, PEM_BODY, PREFIXED].filter((planted) => sent.includes(planted))).toEqual([]);
    const args = (JSON.parse(sent) as { params: { arguments: Record<string, string> } }).params.arguments;
    expect(Object.values(args)).toEqual(expect.arrayContaining(['a key with userinfo', 'a key with a prefixed token']));
    expect(args['header']).toMatch(/^Authorization: /);
    expect(args['token']).toMatch(/^use .* here$/);
  });

  it('a token-shaped string in the input reaches the service masked; keys that hold none go as they are', async () => {
    const g = await serverRig({ oauthLive: true });
    const res = await g.call(fleetBody('atlassian_tool-0', { text: `see ${SHAPED_IN}`, nested: { list: [SHAPED_IN] } }));
    expect(res.statusCode).toBe(200);
    const sent = callsOf(g.mcp, 'tools/call')[0]!.body;
    expect(sent).not.toContain(SHAPED_IN);
    const args = (JSON.parse(sent) as { params: { arguments: Record<string, any> } }).params.arguments;
    expect(Object.keys(args)).toEqual(['text', 'nested']);
    expect(args['text']).toMatch(/^see /);
  });

  it('the record holds the outcome word and names, never the input or the content', async () => {
    const g = await serverRig({ oauthLive: true });
    g.mcp.set({ callText: CONTENT_WORD });
    expect((await g.call(fleetBody('atlassian_tool-0', { q: INPUT_WORD }))).statusCode).toBe(200);
    const text = JSON.stringify((await g.kit())['gatewayOAuth']);
    expect(text).not.toContain(INPUT_WORD);
    expect(text).not.toContain(CONTENT_WORD);
    expect(text).toContain('atlassian_tool-0');
  });

  it("a failed live catalog fetch's word reaches GET /api/kit's gatewayOAuth as catalogFailed (review 4749 F9b)", async () => {
    const g = await serverRig({ oauthLive: true });
    g.mcp.set({ mode: 'forbidden' });
    // The seeded catalog is old, so the tools door answers it and fetches a new one behind the answer, which the service refuses.
    expect((await g.tools({ byId: SESSION, byUuid: UUID })).statusCode).toBe(200);
    await vi.waitFor(async () => {
      expect((await g.kit())['gatewayOAuth']['catalogFailed']).toEqual({ atlassian: { word: 'service-refused', at: expect.any(Number) } });
    }, { timeout: 5_000 });
    // The Linear row's record carries no such field.
    expect((await g.kit())['gateway']['catalogFailed']).toBeUndefined();
  });

  it("the tools door offers the catalog beside Linear's tools; a hand launch only the read tools; in shadow it never fetches", async () => {
    const g = await serverRig();
    const fleet = json(await g.tools({ byId: SESSION, byUuid: UUID }));
    expect(fleet['tools'].map((t: { name: string }) => t.name)).toEqual([...GATEWAY_TOOLS.map((t) => t.name), 'atlassian_tool-0', 'atlassian_tool-1']);
    expect(fleet['tools'].at(-1)).toMatchObject({ service: 'atlassian', remoteName: 'tool-1', write: false, description: 'reads' });
    const hand = json(await g.tools({ byId: HAND }));
    expect(hand['tools'].filter((t: { service: string }) => t.service === 'atlassian').map((t: { name: string }) => t.name)).toEqual(['atlassian_tool-1']);
    expect(g.mcp.requests).toEqual([]);
  });
});

// ─── The doors alone, over a sign-in composition on the loopback fixtures ─────────────────────────────────────────

const REG = '/fixture-home/.cc-sessions';
const FLEET_PATH = path.join(REG, `${SESSION}.launchcred`);
const PIN_PATH = path.join(REG, `${SESSION}.kitpin`);
const HAND_PATH = path.join(REG, 'kit', 'run', `${HAND}.launchcred`);
const SID = 'console-session-a';
const ELEVEN_MIN = 11 * 60_000;

interface DirectRig {
  app: FastifyInstance;
  session: OAuthSession;
  oauth: OAuthFixture;
  mcp: McpFixture;
  oauthRing: GatewayShadowRing;
  /** Tokens the MCP fixture refuses with a 401 (a token the service no longer takes). */
  refused: Set<string>;
  lane: { value: 'live' | 'shadow' };
  offset: { value: number };
  /** Moves the composition's own clock (its tokens and its live fetch's retry hold), apart from the doors' `offset`. */
  sessionOffset: { value: number };
  db: ReturnType<typeof openCoordDb>;
  call: (body: Record<string, unknown>) => Promise<LightMyRequestResponse>;
  tools: (body: Record<string, unknown>) => Promise<LightMyRequestResponse>;
  signIn: () => Promise<void>;
}

async function directRig(o: {
  session?: 'composed' | 'none'; lane?: 'live' | 'shadow'; kit?: readonly KitEntry[];
  /** The composition's answer budget (its own default, 25 s, when absent) and the MCP client's per-call deadline (3 s). */
  budgetMs?: number; mcpDeadlineMs?: number;
} = {}): Promise<DirectRig> {
  const oauth = await startOAuth();
  oauthFx = oauth;
  closers.push(() => oauth.close());
  const refused = new Set<string>();
  const mcp = await startMcp({ acceptToken: (t) => oauth.accessLive(t) && !refused.has(t), readOnlyTools: ['tool-1'] });
  mcpFx = mcp;
  closers.push(() => mcp.close());
  const ccrcDir = path.join(mkTmp('ccrc-gateway-pt-direct-'), '.ccrc');
  const db = openCoordDb(path.join(ccrcDir, 'coord.db'));
  closers.push(async () => db.close());
  const rows = { atlassian: { mcpUrl: mcp.mcpUrl, issuer: oauth.issuer } };
  const offset = { value: 0 };
  const sessionOffset = { value: 0 };
  const session = oauthSession({
    store: new OAuthStore({ ccrcDir, db, register: () => 'masked', rows }),
    http: oauthHttp(fetch, 3_000), mcp: mcpRemote(fetch, o.mcpDeadlineMs ?? 3_000), rows,
    random: (n) => new Uint8Array(randomBytes(n)), sha256: (s) => new Uint8Array(createHash('sha256').update(s).digest()),
    now: () => Date.now() + sessionOffset.value, ...(o.budgetMs === undefined ? {} : { answerBudgetMs: o.budgetMs }),
  });
  const files = new Map<string, MeasuredRead>([
    [FLEET_PATH, { ok: true, content: recordLine() }], [PIN_PATH, { ok: true, content: pinLine(o.kit ?? [CCRC, ATL]) }],
    [HAND_PATH, { ok: true, content: recordLine([CCRC, ATL]) }],
  ]);
  const lane = { value: o.lane ?? 'live' };
  const app = Fastify({ logger: false });
  const { oauthRing } = registerGatewayRoutes(app, {
    mailToken: () => PROXY_TOKEN,
    attribute: async (id, uuid) => (uuid === `u-${id}` ? { ok: true } : { ok: false, error: 'stale-uuid', detail: 'stale' }),
    io: { readFileMeasured: async (p) => files.get(p) ?? { ok: false, reason: 'absent' } },
    registryDir: REG, lane: () => 'shadow', linear: vi.fn(), now: () => Date.now() + offset.value,
    passthrough: { session: () => (o.session === 'none' ? undefined : session), lane: () => lane.value, mask: (t) => SHAPE_ONLY_MASKER.maskText(t) },
  });
  await app.ready();
  closers.unshift(() => app.close());
  const inject = (url: string) => async (body: Record<string, unknown>): Promise<LightMyRequestResponse> => {
    const res = await app.inject({ method: 'POST', url, headers: { 'x-ccrc-mail-token': PROXY_TOKEN, [LAUNCH_CREDENTIAL_HEADER]: CRED }, payload: body });
    seen.push(res.body);
    return res;
  };
  return {
    app, session, oauth, mcp, oauthRing, refused, lane, offset, sessionOffset, db,
    call: inject('/api/gateway/call'),
    tools: inject('/api/gateway/tools'),
    async signIn() {
      const begun = await session.begin('atlassian', 'paste', SID, null);
      if (!begun.ok) throw new Error(`begin refused: ${begun.word}`);
      const res = await fetch(begun.authorizeUrl, { redirect: 'manual' });
      const landed = res.headers.get('location');
      if (landed === null) throw new Error('the fixture did not redirect');
      const done = await session.finishPaste('atlassian', landed, SID);
      if (!done.ok) throw new Error(`finish refused: ${done.word}`);
      mcp.requests.length = 0;
      oauth.requests.length = 0;
    },
  };
}

const refreshes = (o: OAuthFixture) => o.requests.filter((r) => r.path === '/token' && new URLSearchParams(r.body).get('grant_type') === 'refresh_token');
const accessTokens = (o: OAuthFixture): string[] => o.secrets().filter((s) => s.startsWith('fixture-access-'));

describe('the doors alone: the one retry after a refused token', () => {
  it('a 401 refreshes once through the store and asks once more with the new token, which passes', async () => {
    const d = await directRig();
    await d.signIn();
    for (const t of accessTokens(d.oauth)) d.refused.add(t);
    const res = await d.call(fleetBody('atlassian_tool-0', { q: INPUT_WORD }));
    expect(res.statusCode, res.body).toBe(200);
    expect(refreshes(d.oauth)).toHaveLength(1);
    const calls = callsOf(d.mcp, 'tools/call');
    expect(calls).toHaveLength(2);
    expect(d.refused.has(String(calls[1]!.headers.authorization).slice('Bearer '.length))).toBe(false);
    expect(d.oauthRing.view().counts.live).toEqual({ pass: 1 });
  });

  it('a second refusal answers service-sign-in-expired, and there is never a second retry', async () => {
    const d = await directRig();
    await d.signIn();
    d.mcp.set({ mode: 'unauthorized-always' });
    const res = await d.call(fleetBody('atlassian_tool-0'));
    expectWord(res, 'service-sign-in-expired');
    expect(json(res)['detail']).toBeUndefined();
    expect(refreshes(d.oauth)).toHaveLength(1);
    // The ask and its one retry, never a third: the retry, with the new token, starts a new MCP session first (final review M4),
    // and is refused there.
    expect(d.mcp.requests.map((r) => r.rpc)).toEqual(['tools/call', 'initialize']);
    expect(d.oauthRing.view().counts.live).toEqual({ 'service-sign-in-expired': 1 });
  });

  it("a refresh the service answers invalid_grant expires the sign-in; the next call is refused by the verdict, asking no one", async () => {
    const d = await directRig();
    await d.signIn();
    for (const t of accessTokens(d.oauth)) d.refused.add(t);
    d.oauth.set({ modes: { token: 'invalid-grant' } });
    expectWord(await d.call(fleetBody('atlassian_tool-0')), 'service-sign-in-expired');
    d.mcp.requests.length = 0;
    d.oauth.requests.length = 0;
    expectWord(await d.call(fleetBody('atlassian_tool-0')), 'service-sign-in-expired');
    expect(d.mcp.requests).toEqual([]);
    expect(d.oauth.requests).toEqual([]);
  });
});

describe('the doors alone: what reaches the caller', () => {
  it("a remote error's detail never reaches the caller unmasked (no answer hook stands here)", async () => {
    const d = await directRig();
    await d.signIn();
    d.mcp.set({ mode: 'rpc-error', rpcErrorMessage: `bad input ${SHAPED_OUT}` });
    const res = await d.call(fleetBody('atlassian_tool-0'));
    expectWord(res, 'service-refused');
    expect(res.body).not.toContain(SHAPED_OUT);
    expect(json(res)['detail']).toContain('bad input ');
    expect(JSON.stringify(d.oauthRing.view())).not.toContain('bad input');
  });

  it('signed out is service-signed-out; no sign-in composition on the server is service-unmeasured', async () => {
    const d = await directRig();
    expectWord(await d.call(fleetBody('atlassian_tool-0')), 'service-signed-out');
    const none = await directRig({ session: 'none' });
    expectWord(await none.call(fleetBody('atlassian_tool-0')), 'service-unmeasured');
    expect(d.mcp.requests).toEqual([]);
  });

  it('a tool the catalog does not hold is unknown-tool; a Linear tool name is no Atlassian tool', async () => {
    const d = await directRig();
    await d.signIn();
    expectWord(await d.call(fleetBody('atlassian_nope')), 'unknown-tool');
    expectWord(await d.call(fleetBody('linear_issue')), 'unknown-tool');
    expect(d.mcp.requests).toEqual([]);
  });

  it('the ring holds the outcome word, the service and the tool, never the input, the content or a detail', async () => {
    const d = await directRig();
    await d.signIn();
    d.mcp.set({ callText: CONTENT_WORD });
    expect((await d.call(fleetBody('atlassian_tool-0', { q: INPUT_WORD }))).statusCode).toBe(200);
    const v = d.oauthRing.view();
    expect(v.last.map((r) => ({ ...r, at: 0 }))).toEqual([
      { at: 0, launch: { kind: 'fleet', id: SESSION }, service: 'atlassian', tool: 'atlassian_tool-0', lane: 'live', outcome: 'pass' },
    ]);
    expect(JSON.stringify(v)).not.toContain(INPUT_WORD);
    expect(JSON.stringify(v)).not.toContain(CONTENT_WORD);
  });
});

describe("the doors alone: the tools door and the catalog's freshness", () => {
  const atlassianNames = (res: LightMyRequestResponse): string[] =>
    json(res)['tools'].filter((t: { service: string }) => t.service === 'atlassian').map((t: { name: string }) => t.name);

  it('in shadow it never fetches, however old the catalog', async () => {
    const d = await directRig({ lane: 'shadow' });
    await d.signIn();
    d.offset.value = ELEVEN_MIN;
    expect(atlassianNames(await d.tools({ byId: SESSION, byUuid: UUID }))).toEqual(['atlassian_tool-0', 'atlassian_tool-1', 'atlassian_tool-2']);
    expect(d.mcp.requests).toEqual([]);
  });

  it('in live it answers a fresh catalog as stored; one older than 10 minutes is answered at once and refreshed behind the answer (final review I2)', async () => {
    const d = await directRig();
    await d.signIn();
    expect((await d.tools({ byId: SESSION, byUuid: UUID })).statusCode).toBe(200);
    expect(d.mcp.requests).toEqual([]);
    d.offset.value = ELEVEN_MIN;
    d.mcp.set({ toolCount: 4 });
    expect(atlassianNames(await d.tools({ byId: SESSION, byUuid: UUID }))).toEqual(['atlassian_tool-0', 'atlassian_tool-1', 'atlassian_tool-2']);
    await vi.waitFor(() => {
      const cat = d.session.catalog('atlassian');
      expect(cat.kind === 'read' ? cat.tools.length : -1).toBe(4);
    }, { timeout: 5_000 });
    expect(atlassianNames(await d.tools({ byId: SESSION, byUuid: UUID })))
      .toEqual(['atlassian_tool-0', 'atlassian_tool-1', 'atlassian_tool-2', 'atlassian_tool-3']);
    expect(callsOf(d.mcp, 'tools/list').length).toBeGreaterThan(0);
  });

  it('a refresh that fails leaves the stored catalog answered, and the record keeps the failure word', async () => {
    const d = await directRig();
    await d.signIn();
    d.offset.value = ELEVEN_MIN;
    d.mcp.set({ mode: 'forbidden' });
    const res = await d.tools({ byId: SESSION, byUuid: UUID });
    expect(res.statusCode).toBe(200);
    expect(atlassianNames(res)).toEqual(['atlassian_tool-0', 'atlassian_tool-1', 'atlassian_tool-2']);
    // Kept as `catalog:<word>`, so the counts never mix a fetch's failure with a call's outcome (review minor 5); recorded once the
    // refresh behind the answer has ended.
    await vi.waitFor(() => expect(d.oauthRing.view().counts.live).toEqual({ 'catalog:service-refused': 1 }), { timeout: 5_000 });
    expect(d.oauthRing.view().last.map((r) => [r.service, r.tool, r.lane, r.outcome])).toEqual([['atlassian', '', 'live', 'catalog:service-refused']]);
    // And the service's last failed word, for the Kit page's line, kept by the composition alone (review 4749 F9b, I1).
    expect(d.session.catalogFailed()).toEqual({ atlassian: { word: 'service-refused', at: expect.any(Number) } });
    expect(d.oauthRing.view()).not.toHaveProperty('catalogFailed');
  });

  it('a refresh that fails with no stored catalog offers no tool of the service and names it in unmeasured', async () => {
    const d = await directRig();
    d.mcp.set({ mode: 'forbidden' });
    await d.signIn();   // the sign-in's own first fetch fails: signed in, no catalog
    const res = await d.tools({ byId: SESSION, byUuid: UUID });
    expect(res.statusCode).toBe(200);
    expect(json(res)).toEqual({ ok: true, tools: [], unmeasured: [{ service: 'atlassian', word: 'service-tools-unmeasured' }] });
  });

  it('an expired sign-in with no stored catalog is named service-sign-in-expired, as its call is answered (review 4749 F9b)', async () => {
    const d = await directRig();
    d.mcp.set({ mode: 'forbidden' });
    await d.signIn();   // signed in, no catalog
    const held = await d.session.access('atlassian', Date.now());
    if (!('token' in held)) throw new Error('no token after the sign-in');
    d.oauth.set({ modes: { token: 'invalid-grant' } });
    expect(await d.session.access('atlassian', Date.now(), { refused: held.token })).toEqual({ word: 'service-sign-in-expired' });
    const res = await d.tools({ byId: SESSION, byUuid: UUID });
    expect(res.statusCode).toBe(200);
    expect(json(res)).toEqual({ ok: true, tools: [], unmeasured: [{ service: 'atlassian', word: 'service-sign-in-expired' }] });
    expectWord(await d.call(fleetBody('atlassian_tool-0')), 'service-sign-in-expired');
  });

  it("a secret-shaped description the service lists reaches the tools door's answer masked (Review Focus 4, descriptions)", async () => {
    const d = await directRig();
    d.mcp.set({ description: `use it with ${SHAPED_OUT} as the key` });
    await d.signIn();   // the catalog pass masks each description before it is stored
    const res = await d.tools({ byId: SESSION, byUuid: UUID });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain(SHAPED_OUT);
    const descriptions = json(res)['tools'].map((t: { description: string }) => t.description);
    expect(descriptions).toHaveLength(3);
    for (const text of descriptions) {
      expect(text.startsWith('use it with ')).toBe(true);
      expect(text.endsWith(' as the key')).toBe(true);
    }
  });

  it('a hand launch is offered only the read tools', async () => {
    const d = await directRig();
    await d.signIn();
    expect(atlassianNames(await d.tools({ byId: HAND }))).toEqual(['atlassian_tool-1']);
  });
});

describe("fix round 1 ruling: one passthrough service's gap never takes another service's measured tools away", () => {
  const LINEAR_NAMES = GATEWAY_TOOLS.map((t) => t.name);
  const BOTH = [CCRC, ATL, LINEAR];

  for (const lane of ['shadow', 'live'] as const) {
    it(`a kit naming both, Atlassian signed in with no catalog, in ${lane}: Linear's tools, and atlassian named in unmeasured`, async () => {
      const d = await directRig({ lane, kit: BOTH });
      d.mcp.set({ mode: 'forbidden' });
      await d.signIn();   // signed in; the first catalog fetch failed, so none is held (and in live the refresh fails too)
      const res = await d.tools({ byId: SESSION, byUuid: UUID });
      expect(res.statusCode, res.body).toBe(200);
      expect(json(res)['tools'].map((t: { name: string }) => t.name)).toEqual(LINEAR_NAMES);
      expect(json(res)['unmeasured']).toEqual([{ service: 'atlassian', word: 'service-tools-unmeasured' }]);
      // A call to the service still gets its own word from the call door.
      const call = await d.call(fleetBody('atlassian_tool-0'));
      if (lane === 'live') expectWord(call, 'service-tools-unmeasured');
      else { expectWord(call, 'gateway-shadow'); expect(json(call)['would']).toBe('service-tools-unmeasured'); }
    });

    it(`the same with an unreadable sign-in row, in ${lane}: Linear's tools, and atlassian named service-unmeasured`, async () => {
      const d = await directRig({ lane, kit: BOTH });
      await d.signIn();
      // The row cannot be read: its table moved away, so the store's query fails (the schema's CHECK refuses a bad state).
      d.db.prepare('ALTER TABLE kit_service_sign_ins RENAME TO kit_service_sign_ins_moved').run();
      const res = await d.tools({ byId: SESSION, byUuid: UUID });
      expect(res.statusCode, res.body).toBe(200);
      expect(json(res)['tools'].map((t: { name: string }) => t.name)).toEqual(LINEAR_NAMES);
      expect(json(res)['unmeasured']).toEqual([{ service: 'atlassian', word: 'service-unmeasured' }]);
      expect(d.mcp.requests).toEqual([]);
      const call = await d.call(fleetBody('atlassian_tool-0'));
      if (lane === 'live') expectWord(call, 'service-unmeasured');
      else { expectWord(call, 'gateway-shadow'); expect(json(call)['would']).toBe('service-unmeasured'); }
    });
  }

  it('a sign-in read that throws is read as unmeasured at the tools door too, as at the call door (review minor 3)', async () => {
    const d = await directRig({ kit: BOTH });
    await d.signIn();
    vi.spyOn(d.session, 'view').mockImplementation(() => { throw new Error('fixture: the read threw'); });
    const res = await d.tools({ byId: SESSION, byUuid: UUID });
    expect(res.statusCode, res.body).toBe(200);
    expect(json(res)['unmeasured']).toEqual([{ service: 'atlassian', word: 'service-unmeasured' }]);
    expectWord(await d.call(fleetBody('atlassian_tool-0')), 'service-unmeasured');
    expect(lines).toContain('ccrc-server: gateway: the atlassian sign-in read failed with a throw');
  });

  it('every named service measured: no unmeasured field at all', async () => {
    const d = await directRig({ kit: BOTH });
    await d.signIn();
    const res = await d.tools({ byId: SESSION, byUuid: UUID });
    expect(Object.keys(json(res))).toEqual(['ok', 'tools']);
  });
});

describe('final review I2: a passthrough answer fits inside the session client\'s 30 s', () => {
  const LINEAR_NAMES = GATEWAY_TOOLS.map((t) => t.name);
  const BOTH = [CCRC, ATL, LINEAR];
  /** The rig's budget, well under the MCP client's own 60 s deadline here, so only the composition's budget can end a stall. */
  const BUDGET = 600;
  const timed = async <T>(run: () => Promise<T>): Promise<{ value: T; ms: number }> => {
    const t0 = Date.now();
    const value = await run();
    return { value, ms: Date.now() - t0 };
  };

  it("a stalled service with no catalog held: Linear's tools within the budget, the service named in unmeasured, the fetch recorded", async () => {
    const d = await directRig({ kit: BOTH, budgetMs: BUDGET, mcpDeadlineMs: 60_000 });
    d.mcp.set({ mode: 'forbidden' });
    await d.signIn();   // signed in; the sign-in's own catalog fetch failed, so none is held
    // That failure holds the live fetch (review 4749 I1: one record of the last failed fetch): the composition's clock moves past it.
    d.sessionOffset.value = CATALOG_RETRY_AFTER_MS;
    d.mcp.set({ mode: 'stall-sse' });
    const { value: res, ms } = await timed(() => d.tools({ byId: SESSION, byUuid: UUID }));
    expect(res.statusCode, res.body).toBe(200);
    expect(ms).toBeGreaterThanOrEqual(BUDGET - 50);
    expect(ms).toBeLessThan(BUDGET + 2_000);
    expect(json(res)['tools'].map((t: { name: string }) => t.name)).toEqual(LINEAR_NAMES);
    expect(json(res)['unmeasured']).toEqual([{ service: 'atlassian', word: 'service-tools-unmeasured' }]);
    expect(d.oauthRing.view().counts.live).toEqual({ 'catalog:service-unreachable': 1 });
  });

  it('after a failed live fetch, no new fetch for 60 s: the next tools request asks the service nothing and answers at once (T7-4)', async () => {
    const d = await directRig({ kit: BOTH, budgetMs: BUDGET, mcpDeadlineMs: 60_000 });
    d.mcp.set({ mode: 'forbidden' });
    await d.signIn();
    // The sign-in's own failed fetch holds the live fetch too (review 4749 I1): past it, the first tools request fetches.
    d.sessionOffset.value = CATALOG_RETRY_AFTER_MS;
    d.mcp.set({ mode: 'stall-sse' });
    await d.tools({ byId: SESSION, byUuid: UUID });
    const asked = d.mcp.requests.length;
    expect(asked).toBeGreaterThan(0);
    const { value: res, ms } = await timed(() => d.tools({ byId: SESSION, byUuid: UUID }));
    expect(ms).toBeLessThan(BUDGET);
    expect(json(res)['tools'].map((t: { name: string }) => t.name)).toEqual(LINEAR_NAMES);
    expect(json(res)['unmeasured']).toEqual([{ service: 'atlassian', word: 'service-tools-unmeasured' }]);
    expect(d.mcp.requests.length).toBe(asked);
    expect(d.oauthRing.view().counts.live).toEqual({ 'catalog:service-unreachable': 1 });
  });

  it('a held catalog is answered without waiting on a stalled service; the refresh behind it ends at the budget, recorded', async () => {
    const d = await directRig({ budgetMs: 1_500, mcpDeadlineMs: 60_000 });
    await d.signIn();
    d.offset.value = ELEVEN_MIN;
    d.mcp.set({ mode: 'stall-sse' });
    const { value: res, ms } = await timed(() => d.tools({ byId: SESSION, byUuid: UUID }));
    expect(ms).toBeLessThan(1_000);
    expect(json(res)['tools'].map((t: { name: string }) => t.name)).toEqual(['atlassian_tool-0', 'atlassian_tool-1', 'atlassian_tool-2']);
    expect(d.oauthRing.view().counts.live).toEqual({});
    await vi.waitFor(() => expect(d.oauthRing.view().counts.live).toEqual({ 'catalog:service-unreachable': 1 }), { timeout: 5_000 });
  });

  it('a call to a stalled service answers service-unreachable at the budget, its detail naming the budget, never the input', async () => {
    const d = await directRig({ budgetMs: BUDGET, mcpDeadlineMs: 60_000 });
    await d.signIn();
    d.mcp.set({ mode: 'stall-sse' });
    const { value: res, ms } = await timed(() => d.call(fleetBody('atlassian_tool-0', { q: INPUT_WORD })));
    expect(ms).toBeLessThan(BUDGET + 2_000);
    expectWord(res, 'service-unreachable');
    expect(json(res)['detail']).toBe(`no answer within the gateway's ${BUDGET / 1000} s budget`);
    expect(d.oauthRing.view().counts.live).toEqual({ 'service-unreachable': 1 });
  });
});
