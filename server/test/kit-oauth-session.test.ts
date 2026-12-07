// Kit W5, Task 6: the sign-in's one composition (`server/src/kit/oauthSession.ts`) and the catalog pass (`oauthPolicy.ts#catalogOf`).
// The catalog pass is pure: a remote tool's name through `passthroughToolName` (one that cannot be made is dropped and counted,
// and so is a second tool under a name already taken), `write` unless the remote marks it `readOnlyHint: true`, and the
// description masked by the egress profile and cut at 2048 UTF-8 bytes, never inside a character. The refresher runs against the
// loopback OAuth fixture: a refresh the service refuses with an error naming neither the grant nor the client (`refresh-refused`,
// review 4749 m2, which expires the sign-in and keeps the client) reaches the store as it is, with one console line that names the
// service and nothing the service said; `invalid_grant`, `client-refused` (review 4749 F4, which expires the sign-in and forgets
// the client) and new tokens pass through as they are. No
// fixture value reaches a console line in any case of this file.
import { createHash, randomBytes } from 'node:crypto';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openCoordDb } from '../src/coord/db.js';
import { CATALOG_DESCRIPTION_MAX_BYTES, CATALOG_RETRY_AFTER_MS, catalogOf, type RemoteToolFacts } from '../src/kit/oauthPolicy.js';
import { oauthHttp, type OAuthHttp } from '../src/kit/oauthHttp.js';
import { mcpRemote, type McpRemote } from '../src/kit/mcpRemote.js';
import { OAuthStore } from '../src/kit/oauthStore.js';
import {
  MAX_PENDING_FLOWS, PASSTHROUGH_ANSWER_BUDGET_MS, oauthSession, type OAuthSession, type OAuthSessionDeps, type OAuthSessionRows, type PassthroughService,
} from '../src/kit/oauthSession.js';
import { CCRC_MCP_TOOL_PREFIX, CLAUDE_TOOL_NAME_MAX } from '../../shared/gateway.js';
import { start as startOAuth, type OAuthFixture } from './fixtures/oauthFixtureServer.js';
import { start as startMcp, type McpFixture } from './fixtures/mcpFixtureServer.js';
import { mkTmp } from './tmpHelpers.js';

const tool = (name: string, extra: Partial<RemoteToolFacts> = {}): RemoteToolFacts => ({
  name, description: `the ${name} tool`, inputSchema: { type: 'object', properties: {} }, annotations: null, ...extra,
});

describe('the catalog pass (catalogOf, L1)', () => {
  it('names each tool <service>_<remote name> and keeps its schema', () => {
    const r = catalogOf('atlassian', [tool('getIssue'), tool('search-pages')]);
    expect(r.dropped).toBe(0);
    expect(r.tools.map((t) => [t.service, t.name, t.remoteName])).toEqual([
      ['atlassian', 'atlassian_getIssue', 'getIssue'], ['atlassian', 'atlassian_search-pages', 'search-pages'],
    ]);
    expect(r.tools[0]!.inputSchema).toEqual({ type: 'object', properties: {} });
  });

  it('drops and counts a tool whose name cannot be made: outside the grammar, or past the full-name limit', () => {
    const room = CLAUDE_TOOL_NAME_MAX - CCRC_MCP_TOOL_PREFIX.length - 'atlassian_'.length;
    const fits = 'a'.repeat(room);
    const r = catalogOf('atlassian', [tool('has space'), tool('dotted.name'), tool(fits), tool(`${fits}b`), tool('')]);
    expect(r.tools.map((t) => t.remoteName)).toEqual([fits]);
    expect(r.dropped).toBe(4);
  });

  it('drops and counts a second tool under a name already taken', () => {
    const r = catalogOf('atlassian', [tool('getIssue'), tool('getIssue', { description: 'another' })]);
    expect(r.tools).toHaveLength(1);
    expect(r.tools[0]!.description).toBe('the getIssue tool');
    expect(r.dropped).toBe(1);
  });

  it('writes unless the remote marks the tool readOnlyHint: true; unmarked or anything else is a write', () => {
    const r = catalogOf('atlassian', [
      tool('a', { annotations: { readOnlyHint: true } }), tool('b', { annotations: null }), tool('c', { annotations: {} }),
      tool('d', { annotations: { readOnlyHint: 'true' } }), tool('e', { annotations: { readOnlyHint: false } }),
      tool('f', { annotations: { readOnlyHint: 1 } }),
    ]);
    expect(r.tools.map((t) => [t.remoteName, t.write])).toEqual([
      ['a', false], ['b', true], ['c', true], ['d', true], ['e', true], ['f', true],
    ]);
  });

  it('masks a secret-shaped string in a description by the egress profile', () => {
    const shaped = `sk-${'A1b2C3d4E5f6G7h8'.repeat(3)}`;
    const r = catalogOf('atlassian', [tool('a', { description: `call it with ${shaped} please` })]);
    expect(r.tools[0]!.description).not.toContain(shaped);
    expect(r.tools[0]!.description).toContain('please');
  });

  it(`cuts a description at ${CATALOG_DESCRIPTION_MAX_BYTES} UTF-8 bytes, never inside a character`, () => {
    expect(CATALOG_DESCRIPTION_MAX_BYTES).toBe(2048);
    const ascii = 'x'.repeat(5000);
    expect(Buffer.byteLength(catalogOf('atlassian', [tool('a', { description: ascii })]).tools[0]!.description)).toBe(2048);
    // Three-byte characters: 2048 is not a multiple of 3, so a byte cut would split the 683rd.
    const wide = '€'.repeat(1000);
    const cut = catalogOf('atlassian', [tool('a', { description: wide })]).tools[0]!.description;
    expect(Buffer.byteLength(cut)).toBe(2046);
    expect(cut).toBe('€'.repeat(682));
    expect(cut).not.toContain('�');
    const short = 'a short one';
    expect(catalogOf('atlassian', [tool('a', { description: short })]).tools[0]!.description).toBe(short);
  });

  it('does not change what it was handed', () => {
    const remote = [tool('a', { annotations: { readOnlyHint: true } })];
    const before = JSON.stringify(remote);
    catalogOf('atlassian', remote);
    expect(JSON.stringify(remote)).toBe(before);
  });
});

// ─── The refresher, over the loopback OAuth fixture ────────────────────────────────────────────────────────────

let lines: string[] = [];
let oauth: OAuthFixture;
let mcp: McpFixture;
let session: OAuthSession;
let store: OAuthStore;
/** A session over this case's store and fixtures, with the HTTP adapter `wrap` returns (the real one by default), and any deps
 *  `over` names in place of the case's own (the final review's cases: a clock, a stalled MCP client). */
let build: (wrap?: (http: OAuthHttp) => OAuthHttp, over?: Partial<OAuthSessionDeps>) => OAuthSession;

const SID = 'console-session-a';

beforeEach(async () => {
  lines = [];
  for (const m of ['log', 'warn', 'error', 'info', 'debug'] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
  }
  oauth = await startOAuth();
  mcp = await startMcp({ acceptToken: (t) => oauth.accessLive(t) });
  const ccrcDir = path.join(mkTmp('ccrc-kit-oauth-session-'), '.ccrc');
  const rows = { atlassian: { mcpUrl: mcp.mcpUrl, issuer: oauth.issuer } };
  const db = openCoordDb(path.join(ccrcDir, 'coord.db'));
  store = new OAuthStore({ ccrcDir, db, register: () => 'masked', rows });
  build = (wrap = (h) => h, over = {}) => oauthSession({
    store, http: wrap(oauthHttp(fetch, 2_000)), mcp: mcpRemote(fetch, 2_000), rows,
    random: (n) => new Uint8Array(randomBytes(n)), sha256: (s) => new Uint8Array(createHash('sha256').update(s).digest()),
    now: () => Date.now(), ...over,
  });
  session = build();
});

afterEach(async () => {
  vi.restoreAllMocks();
  const secrets = [...oauth.secrets(), ...mcp.secrets()];
  for (const l of lines) for (const s of secrets) expect(l.includes(s), 'a fixture value reached a console line').toBe(false);
  await oauth.close();
  await mcp.close();
});

/** A paste-mode sign-in through the session's own begin and finish, the browser's step played by a manual fetch. */
async function signIn(s: OAuthSession = session): Promise<void> {
  const begun = await s.begin('atlassian', 'paste', SID, null);
  if (!begun.ok) throw new Error(`begin refused: ${begun.word}`);
  const res = await fetch(begun.authorizeUrl, { redirect: 'manual' });
  const landed = res.headers.get('location');
  if (landed === null) throw new Error('the fixture did not redirect');
  const done = await s.finishPaste('atlassian', landed, SID);
  if (!done.ok) throw new Error(`finish refused: ${done.word}`);
}

const refreshTokens = (): string[] => oauth.secrets().filter((s) => s.startsWith('fixture-refresh-'));

describe('refresherFor (the store refresher over oauthHttp.refresh)', () => {
  it('passes new tokens through, sent with the held client id and the MCP URL as the resource', async () => {
    await signIn();
    const held = refreshTokens().at(-1)!;
    const answer = await session.refresherFor('atlassian')(held);
    expect(typeof answer).toBe('object');
    if (typeof answer === 'object') expect(oauth.accessLive(answer.access)).toBe(true);
    const asked = oauth.requests.filter((r) => r.path === '/token').at(-1)!;
    const form = new URLSearchParams(asked.body);
    expect(form.get('grant_type')).toBe('refresh_token');
    expect(form.get('resource')).toBe(mcp.mcpUrl);
    const clientId = oauth.requests.find((r) => r.path === '/authorize')!.query['client_id'];
    expect(clientId).toMatch(/^fixture-client-/);
    expect(form.get('client_id')).toBe(clientId);
  });

  it("passes refresh-refused (an error naming neither the grant nor the client) through, with one console line naming the service and nothing else", async () => {
    await signIn();
    oauth.set({ modes: { token: 'refuse-other' } });
    lines.length = 0;
    const answer = await session.refresherFor('atlassian')(refreshTokens().at(-1)!);
    expect(answer).toBe('refresh-refused');
    expect(lines).toEqual(['ccrc-server: kit oauth: atlassian refused the refresh; the sign-in is expired']);
  });

  it.each([
    ['rate-limited', 'a 429 {"error":"too_many_requests"}'],
    ['timeout-408', 'a 408 {"error":"temporarily_unavailable"}'],
    ['rate-limited-invalid-grant', 'a 429 {"error":"invalid_grant"}, review 4760 a'],
  ] as const)('a refresh answered %s (%s) is unreachable and costs no sign-in (review 4756 F2)', async (mode, _answer) => {
    await signIn();
    const held = await session.access('atlassian', Date.now());
    if (!('token' in held)) throw new Error('no token after the sign-in');
    const clientBefore = store.client('atlassian');
    oauth.set({ modes: { token: mode } });
    lines.length = 0;
    expect(await session.refresherFor('atlassian')(refreshTokens().at(-1)!)).toBe('unreachable');
    // The service refused the held token, so the store refreshes, and the service answers not now: unreachable, nothing expired.
    expect(await session.access('atlassian', Date.now(), { refused: held.token })).toEqual({ word: 'service-unreachable' });
    expect(lines).toEqual([]);
    expect(session.view('atlassian').state).toBe('signed-in');
    expect(store.client('atlassian')).toEqual(clientBefore);
    expect(store.refreshToken('atlassian').state).toBe('value');
    // The held access token still lives, so an ask that names no refused token is answered with it, asking the service nothing.
    const tokenCalls = oauth.requests.filter((q) => q.path === '/token').length;
    expect(await session.access('atlassian', Date.now())).toEqual({ token: held.token });
    expect(oauth.requests.filter((q) => q.path === '/token').length).toBe(tokenCalls);
    // Once the service answers again, the refresh goes through.
    oauth.set({ modes: { token: 'ok' } });
    const again = await session.access('atlassian', Date.now(), { refused: held.token });
    expect('token' in again && again.token !== held.token).toBe(true);
  });

  it('a refresh the service refuses with another OAuth error on a 4xx expires the sign-in and keeps the client (review 4749 m2)', async () => {
    oauth.set({ clientSecret: true });
    await signIn();
    const held = await session.access('atlassian', Date.now());
    if (!('token' in held)) throw new Error('no token after the sign-in');
    const clientBefore = store.client('atlassian');
    expect(clientBefore.kind).toBe('read');
    oauth.set({ modes: { token: 'refuse-other' } });
    lines.length = 0;
    expect(await session.access('atlassian', Date.now(), { refused: held.token })).toEqual({ word: 'service-sign-in-expired' });
    expect(lines).toEqual(['ccrc-server: kit oauth: atlassian refused the refresh; the sign-in is expired']);
    expect(session.view('atlassian').state).toBe('expired');
    expect(store.refreshToken('atlassian')).toEqual({ state: 'absent' });
    // The client stays registered, its secret with it.
    expect(store.client('atlassian')).toEqual({ ...clientBefore, state: 'expired' });
    expect(store.clientSecret('atlassian').state).toBe('value');
    // Every later ask is refused by the row, asking the service nothing.
    const tokenCalls = oauth.requests.filter((q) => q.path === '/token').length;
    expect(await session.access('atlassian', Date.now())).toEqual({ word: 'service-sign-in-expired' });
    expect(oauth.requests.filter((q) => q.path === '/token').length).toBe(tokenCalls);
    // Sign in again under the same client: no new registration.
    oauth.set({ modes: { token: 'ok' } });
    const before = oauth.requests.filter((q) => q.path === '/register').length;
    await signIn();
    expect(oauth.requests.filter((q) => q.path === '/register').length).toBe(before);
    expect(session.view('atlassian').state).toBe('signed-in');
  });

  it("passes the service's invalid_grant through as 'invalid-grant', with no console line", async () => {
    await signIn();
    oauth.set({ modes: { token: 'invalid-grant' } });
    lines.length = 0;
    expect(await session.refresherFor('atlassian')(refreshTokens().at(-1)!)).toBe('invalid-grant');
    expect(lines).toEqual([]);
  });

  it.each(['refuse', 'refuse-401'] as const)(
    'a refresh the service answers invalid_client (%s) expires the sign-in, forgets the client, and the next sign-in registers again (review 4749 F4)',
    async (mode) => {
      oauth.set({ clientSecret: true });
      await signIn();
      expect(store.clientSecret('atlassian').state).toBe('value');
      const held = await session.access('atlassian', Date.now());
      if (!('token' in held)) throw new Error('no token after the sign-in');
      oauth.set({ modes: { token: mode } });
      lines.length = 0;
      // The service refused the held token (a 401 at the MCP service): the store refreshes, and the service refuses the client.
      expect(await session.access('atlassian', Date.now(), { refused: held.token })).toEqual({ word: 'service-sign-in-expired' });
      expect(lines).toEqual(['ccrc-server: kit oauth: atlassian refused the registered client; the sign-in is expired and the client forgotten']);
      expect(session.view('atlassian').state).toBe('expired');
      expect(store.client('atlassian')).toEqual({ kind: 'absent' });
      expect(store.refreshToken('atlassian')).toEqual({ state: 'absent' });
      expect(store.clientSecret('atlassian')).toEqual({ state: 'absent' });
      // Every later ask is refused by the row, asking the service nothing.
      const tokenCalls = oauth.requests.filter((q) => q.path === '/token').length;
      expect(await session.access('atlassian', Date.now())).toEqual({ word: 'service-sign-in-expired' });
      expect(oauth.requests.filter((q) => q.path === '/token').length).toBe(tokenCalls);
      // Sign in again: a new registration, and the row is signed in under the new client.
      oauth.set({ modes: { token: 'ok' } });
      const before = oauth.requests.filter((q) => q.path === '/register').length;
      await signIn();
      expect(oauth.requests.filter((q) => q.path === '/register').length).toBe(before + 1);
      expect(session.view('atlassian').state).toBe('signed-in');
      expect(store.client('atlassian')).toMatchObject({ kind: 'read', state: 'signed-in' });
    },
  );

  it("answers 'unreachable' when no client is registered, without asking the token endpoint", async () => {
    expect(await session.refresherFor('atlassian')('fixture-refresh-never-issued')).toBe('unreachable');
    expect(oauth.requests.filter((r) => r.path === '/token')).toEqual([]);
  });

  it('fetchCatalog stores the catalog the service lists, through the access the sign-in holds', async () => {
    await signIn();
    const r = await session.fetchCatalog('atlassian', Date.now());
    expect(r).toEqual({ ok: true, tools: 3, dropped: 0 });
    const cat = session.catalog('atlassian');
    expect(cat.kind).toBe('read');
    if (cat.kind === 'read') expect(cat.tools.map((t) => t.name)).toEqual(['atlassian_tool-0', 'atlassian_tool-1', 'atlassian_tool-2']);
  });

  it("fetchCatalog counts an entry the MCP client skipped with the catalog pass's own drops (review 4749 F8)", async () => {
    await signIn();
    mcp.set({ mode: 'bad-tool-schema' });
    expect(await session.fetchCatalog('atlassian', Date.now())).toEqual({ ok: true, tools: 2, dropped: 1 });
    expect(session.view('atlassian')).toMatchObject({ state: 'signed-in', tools: 2, dropped: 1 });
  });
});

// ─── Fix round 1: a sign-in in the other mode, the busy guard around sign-out, the flows cap and the retry ──────────

const CONSOLE = 'https://console.example';
const BUSY = { ok: false, word: 'oauth-busy' };

/** The browser's step: the authorization URL followed once, answering the address the fixture sent it back to. */
async function authorizeAt(url: string): Promise<URL> {
  const res = await fetch(url, { redirect: 'manual' });
  const landed = res.headers.get('location');
  if (landed === null) throw new Error('the fixture did not redirect');
  return new URL(landed);
}
const queryOf = (u: URL): { state?: string; code?: string; error?: string } => Object.fromEntries(u.searchParams);
const registrations = (): number => oauth.requests.filter((q) => q.path === '/register').length;
const refreshCalls = (): number =>
  oauth.requests.filter((q) => q.path === '/token' && new URLSearchParams(q.body).get('grant_type') === 'refresh_token').length;

/** An adapter whose `which` calls wait for `release()`; `began` resolves when the first of them has started. */
function heldAt(which: 'exchange' | 'revoke' | 'refresh'): { wrap: (h: OAuthHttp) => OAuthHttp; release: () => void; began: Promise<void> } {
  let release!: () => void;
  let entered!: () => void;
  const gate = new Promise<void>((res) => { release = res; });
  const began = new Promise<void>((res) => { entered = res; });
  const wrap = (h: OAuthHttp): OAuthHttp => {
    const inner = h[which] as (...a: unknown[]) => Promise<unknown>;
    return { ...h, [which]: async (...a: unknown[]) => { entered(); await gate; return inner(...a); } } as OAuthHttp;
  };
  return { wrap, release: () => release(), began };
}

describe('a sign-in begun in the other mode (Review Minor 1): its new client is recorded only after its exchange', () => {
  it('a working sign-in survives one begun in the other mode and abandoned', async () => {
    await signIn();
    const client = store.client('atlassian');
    const token = await session.access('atlassian', Date.now());
    expect('token' in token).toBe(true);
    const begun = await session.begin('atlassian', 'callback', SID, CONSOLE);
    expect(begun.ok).toBe(true);
    // The other mode's redirect needed a client of its own, registered at the service but not recorded here.
    expect(registrations()).toBe(2);
    expect(store.client('atlassian')).toEqual(client);
    expect(session.view('atlassian').state).toBe('signed-in');
    expect(await session.access('atlassian', Date.now())).toEqual(token);
    expect(await session.fetchCatalog('atlassian', Date.now())).toEqual({ ok: true, tools: 3, dropped: 0 });
  });

  it('a working sign-in survives one refused at the callback: denied by the operator, or its exchange refused', async () => {
    await signIn();
    const client = store.client('atlassian');
    const token = await session.access('atlassian', Date.now());
    oauth.set({ modes: { authorize: 'deny' } });
    const denied = await session.begin('atlassian', 'callback', SID, CONSOLE);
    if (!denied.ok) throw new Error(denied.word);
    expect(await session.finishCallback(queryOf(await authorizeAt(denied.authorizeUrl)), SID)).toEqual({ ok: false, word: 'oauth-denied' });
    oauth.set({ modes: { authorize: 'ok', token: 'refuse' } });
    const refused = await session.begin('atlassian', 'callback', SID, CONSOLE);
    if (!refused.ok) throw new Error(refused.word);
    expect(await session.finishCallback(queryOf(await authorizeAt(refused.authorizeUrl)), SID)).toMatchObject({ ok: false, word: 'oauth-exchange-refused' });
    expect(store.client('atlassian')).toEqual(client);
    expect(session.view('atlassian').state).toBe('signed-in');
    expect(await session.access('atlassian', Date.now())).toEqual(token);
  });

  it('finished, the new client and its tokens replace the old sign-in; a second press reuses the pending registration', async () => {
    await signIn();
    const old = store.client('atlassian');
    await session.begin('atlassian', 'callback', SID, CONSOLE);
    const begun = await session.begin('atlassian', 'callback', SID, CONSOLE);
    if (!begun.ok) throw new Error(begun.word);
    expect(registrations()).toBe(2);
    const done = await session.finishCallback(queryOf(await authorizeAt(begun.authorizeUrl)), SID);
    expect(done).toEqual({ ok: true, catalog: { ok: true, tools: 3, dropped: 0 } });
    const now = store.client('atlassian');
    expect(now.kind === 'read' && old.kind === 'read' && now.clientId !== old.clientId).toBe(true);
    expect(now).toMatchObject({ kind: 'read', redirectUri: `${CONSOLE}/api/kit/oauth/callback` });
    expect(session.view('atlassian').state).toBe('signed-in');
  });
});

describe('one act of a service at a time (Review Minor 2, Minor 3): the exchange and the sign-out each hold the service', () => {
  it('a sign-out and a Check again answer oauth-busy while an exchange runs', async () => {
    const h = heldAt('exchange');
    const s = build(h.wrap);
    const begun = await s.begin('atlassian', 'paste', SID, null);
    if (!begun.ok) throw new Error(begun.word);
    const finishing = s.finishPaste('atlassian', (await authorizeAt(begun.authorizeUrl)).href, SID);
    await h.began;
    expect(await s.signOut('atlassian')).toEqual(BUSY);
    expect(await s.check('atlassian')).toEqual(BUSY);
    h.release();
    expect(await finishing).toEqual({ ok: true, catalog: { ok: true, tools: 3, dropped: 0 } });
    expect(s.view('atlassian').state).toBe('signed-in');
  });

  it.each(['paste', 'callback'] as const)('a %s finish, a Check again and a sign-in answer oauth-busy while a sign-out runs', async (mode) => {
    const h = heldAt('revoke');
    const s = build(h.wrap);
    await signIn(s);
    const begun = await s.begin('atlassian', mode, SID, CONSOLE);
    if (!begun.ok) throw new Error(begun.word);
    const landed = await authorizeAt(begun.authorizeUrl);
    const finish = (): ReturnType<OAuthSession['finishPaste']> =>
      (mode === 'paste' ? s.finishPaste('atlassian', landed.href, SID) : s.finishCallback(queryOf(landed), SID));
    const tokensBefore = oauth.requests.filter((q) => q.path === '/token').length;
    const signing = s.signOut('atlassian');
    await h.began;
    expect(await finish()).toEqual(BUSY);
    expect(await s.check('atlassian')).toEqual(BUSY);
    expect(await s.begin('atlassian', mode, SID, CONSOLE)).toEqual(BUSY);
    h.release();
    expect(await signing).toEqual({ ok: true, signedOut: true, revoked: { refresh: 'revoked', access: 'revoked' } });
    // No code was exchanged meanwhile, and the flow went with the sign-out.
    expect(oauth.requests.filter((q) => q.path === '/token').length).toBe(tokensBefore);
    expect(s.view('atlassian').state).toBe('signed-out');
    expect(await finish()).toEqual({ ok: false, word: 'oauth-state-unknown' });
  });
});

describe('tokens dropped without being kept are revoked, best effort (review 4749 F7)', () => {
  const revocations = (): URLSearchParams[] => oauth.requests.filter((q) => q.path === '/revoke').map((q) => new URLSearchParams(q.body));
  const minted = (kind: 'access' | 'refresh'): string[] => oauth.secrets().filter((s) => s.startsWith(`fixture-${kind}-`));
  /** The case's store with one method answering as `over` says, every other method the real store's. */
  const storeWith = (over: Partial<Pick<OAuthStore, 'saveClient' | 'saveTokens'>>): OAuthStore => Object.assign(Object.create(store) as OAuthStore, over);

  it("a client change drops the old client's tokens and revokes them with the old client's id", async () => {
    await signIn();
    const old = store.client('atlassian');
    if (old.kind !== 'read') throw new Error('no client after the sign-in');
    const [access] = minted('access');
    const [refresh] = minted('refresh');
    const begun = await session.begin('atlassian', 'callback', SID, CONSOLE);
    if (!begun.ok) throw new Error(begun.word);
    expect(await session.finishCallback(queryOf(await authorizeAt(begun.authorizeUrl)), SID)).toMatchObject({ ok: true });
    await vi.waitFor(() => expect(revocations()).toHaveLength(2), { timeout: 5_000 });
    expect(revocations().map((f) => [f.get('token'), f.get('client_id')])).toEqual([[refresh, old.clientId], [access, old.clientId]]);
    expect(oauth.accessLive(access!)).toBe(false);
    // The new sign-in stands.
    expect(session.view('atlassian').state).toBe('signed-in');
  });

  type StoreOver = Partial<Pick<OAuthStore, 'saveClient' | 'saveTokens'>>;
  const cases: [string, StoreOver, string][] = [
    ['saveTokens answers unmeasured', { saveTokens: async (): Promise<'unmeasured'> => 'unmeasured' }, 'service-unmeasured'],
    ['saveTokens answers busy', { saveTokens: async (): Promise<'busy'> => 'busy' }, 'oauth-busy'],
    ['saveClient answers unmeasured', { saveClient: async (): Promise<'unmeasured'> => 'unmeasured' }, 'service-unmeasured'],
    ['saveClient answers busy', { saveClient: async (): Promise<'busy'> => 'busy' }, 'oauth-busy'],
  ];
  it.each(cases)('an exchange whose tokens could not be kept (%s) revokes them and answers its word', async (_label, over, word) => {
    const s = build(undefined, { store: storeWith(over) });
    const begun = await s.begin('atlassian', 'paste', SID, null);
    if (!begun.ok) throw new Error(begun.word);
    lines.length = 0;
    expect(await s.finishPaste('atlassian', (await authorizeAt(begun.authorizeUrl)).href, SID)).toMatchObject({ ok: false, word });
    const [access] = minted('access');
    const [refresh] = minted('refresh');
    await vi.waitFor(() => expect(revocations()).toHaveLength(2), { timeout: 5_000 });
    expect(revocations().map((f) => f.get('token'))).toEqual([refresh, access]);
    expect(oauth.accessLive(access!)).toBe(false);
    expect(lines).toEqual([]);
  });

  it('a revocation that fails changes no answer and writes no line', async () => {
    oauth.set({ modes: { revoke: 'refuse' } });
    const s = build(undefined, { store: storeWith({ saveTokens: async (): Promise<'unmeasured'> => 'unmeasured' }) });
    const begun = await s.begin('atlassian', 'paste', SID, null);
    if (!begun.ok) throw new Error(begun.word);
    lines.length = 0;
    expect(await s.finishPaste('atlassian', (await authorizeAt(begun.authorizeUrl)).href, SID))
      .toEqual({ ok: false, word: 'service-unmeasured', detail: 'the tokens could not be stored' });
    await vi.waitFor(() => expect(revocations()).toHaveLength(2), { timeout: 5_000 });
    expect(lines).toEqual([]);
  });
});

describe('one sign-in per service at a time (review 4749 F5, F14)', () => {
  it('two simultaneous presses: one flow, one registration at the service, and the second press answers oauth-busy', async () => {
    const [a, b] = await Promise.all([session.begin('atlassian', 'paste', SID, null), session.begin('atlassian', 'paste', SID, null)]);
    expect(a.ok).toBe(true);
    expect(b).toEqual(BUSY);
    expect(registrations()).toBe(1);
    if (!a.ok) return;
    // The one flow finishes: nothing dropped it.
    const done = await session.finishPaste('atlassian', (await authorizeAt(a.authorizeUrl)).href, SID);
    expect(done).toEqual({ ok: true, catalog: { ok: true, tools: 3, dropped: 0 } });
  });

  it('a press after the first flow is stored starts anew and replaces it, reusing its registration', async () => {
    const first = await session.begin('atlassian', 'paste', SID, null);
    const second = await session.begin('atlassian', 'paste', SID, null);
    if (!first.ok || !second.ok) throw new Error('a sequential press was refused');
    expect(registrations()).toBe(1);
    expect(await session.finishPaste('atlassian', (await authorizeAt(first.authorizeUrl)).href, SID)).toEqual({ ok: false, word: 'oauth-state-unknown' });
    expect(await session.finishPaste('atlassian', (await authorizeAt(second.authorizeUrl)).href, SID))
      .toEqual({ ok: true, catalog: { ok: true, tools: 3, dropped: 0 } });
  });

  it('a press refused at its discovery leaves the service free: the next press starts', async () => {
    oauth.set({ modes: { metadata: 'not-json' } });
    expect((await session.begin('atlassian', 'paste', SID, null)).ok).toBe(false);
    oauth.set({ modes: { metadata: 'ok' } });
    expect((await session.begin('atlassian', 'paste', SID, null)).ok).toBe(true);
  });
});

describe('the pending flows cap (Review Minor 3)', () => {
  it(`holds at most ${MAX_PENDING_FLOWS} flows across services: a ninth begin drops the oldest, whose state then reads unknown`, async () => {
    const names = Array.from({ length: MAX_PENDING_FLOWS + 1 }, (_, i) => `svc${i}`) as unknown as PassthroughService[];
    const base = 'https://mcp.service-a.example';
    const rows = Object.fromEntries(names.map((n) => [n, { mcpUrl: `${base}/${n}`, issuer: base }])) as unknown as OAuthSessionRows;
    const meta = { issuer: base, authorization: `${base}/authorize`, token: `${base}/token`, registration: `${base}/register`, revocation: null };
    const exchanged: string[] = [];
    const http = {
      discover: async () => ({ ok: true, meta }),
      register: async () => ({ ok: true, clientId: 'client-stub', clientSecret: null }),
      exchange: async (_m: unknown, _c: unknown, code: string) => { exchanged.push(code); return { ok: false, word: 'oauth-exchange-refused', detail: 'stub' }; },
    } as unknown as OAuthHttp;
    const s = oauthSession({
      store: { client: () => ({ kind: 'absent' }) } as unknown as OAuthStore, http, mcp: {} as McpRemote, rows,
      random: (n) => new Uint8Array(randomBytes(n)), sha256: (x) => new Uint8Array(createHash('sha256').update(x).digest()),
      now: () => Date.now(),
    });
    const states: string[] = [];
    for (const n of names) {
      const b = await s.begin(n, 'callback', SID, CONSOLE);
      if (!b.ok) throw new Error(b.word);
      states.push(new URL(b.authorizeUrl).searchParams.get('state')!);
    }
    expect(await s.finishCallback({ state: states[0]!, code: 'code-0' }, SID)).toEqual({ ok: false, word: 'oauth-state-unknown' });
    for (const [i, state] of states.slice(1).entries()) {
      expect(await s.finishCallback({ state, code: `code-${i + 1}` }, SID)).toMatchObject({ ok: false, word: 'oauth-exchange-refused' });
    }
    expect(exchanged).toEqual(states.slice(1).map((_, i) => `code-${i + 1}`));
  });
});

describe('fetchCatalog after a refused token (Review Minor 3)', () => {
  it('a 401 refreshes and asks once more with the new token', async () => {
    await signIn();
    const held = oauth.secrets().filter((x) => x.startsWith('fixture-access-')).at(-1)!;
    // The service forgets the held token behind the store's back, so the next list answers 401.
    await fetch(`${oauth.url}/revoke`, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: held }).toString(),
    });
    expect(oauth.accessLive(held)).toBe(false);
    const before = refreshCalls();
    expect(await session.fetchCatalog('atlassian', Date.now())).toEqual({ ok: true, tools: 3, dropped: 0 });
    expect(refreshCalls()).toBe(before + 1);
  });

  it('a second 401, after the refresh, is service-sign-in-expired (Task 7 fix round 1: the one retry, one word)', async () => {
    await signIn();
    mcp.set({ mode: 'unauthorized-always' });
    const before = refreshCalls();
    expect(await session.fetchCatalog('atlassian', Date.now())).toEqual({ ok: false, word: 'service-sign-in-expired' });
    expect(refreshCalls()).toBe(before + 1);
  });
});

describe('callTool: the gateway call through the held access, with the same one retry (Task 7 fix round 1)', () => {
  const calls = (): number => mcp.requests.filter((r) => r.rpc === 'tools/call').length;

  it('calls the tool with the held token and answers the result', async () => {
    await signIn();
    const r = await session.callTool('atlassian', 'tool-1', { q: 'a' }, Date.now());
    expect(r.ok).toBe(true);
    if (r.ok) expect(JSON.parse((r.result.content[0] as { text: string }).text)).toEqual({ name: 'tool-1', arguments: { q: 'a' } });
    expect(calls()).toBe(1);
  });

  it('a 401 refreshes once and calls once more with the new token', async () => {
    await signIn();
    const held = oauth.secrets().filter((x) => x.startsWith('fixture-access-')).at(-1)!;
    await fetch(`${oauth.url}/revoke`, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: held }).toString(),
    });
    const before = refreshCalls();
    const r = await session.callTool('atlassian', 'tool-0', {}, Date.now());
    expect(r.ok).toBe(true);
    expect(refreshCalls()).toBe(before + 1);
    expect(calls()).toBe(2);
  });

  it('a second 401 is service-sign-in-expired, the same word as the catalog fetch, after exactly two asks and one refresh', async () => {
    await signIn();
    mcp.set({ mode: 'unauthorized-always' });
    mcp.requests.length = 0;
    const before = refreshCalls();
    expect(await session.callTool('atlassian', 'tool-0', {}, Date.now())).toEqual({ ok: false, word: 'service-sign-in-expired' });
    expect(refreshCalls()).toBe(before + 1);
    // The ask, then its one retry with the new token, which starts a new MCP session first (final review M4) and is refused there.
    expect(mcp.requests.map((r) => r.rpc)).toEqual(['tools/call', 'initialize']);
  });

  it("another failure keeps the adapter's word and detail (the gateway masks the detail before it answers)", async () => {
    await signIn();
    mcp.set({ mode: 'rpc-error', rpcErrorMessage: 'fixture error text' });
    expect(await session.callTool('atlassian', 'tool-0', {}, Date.now()))
      .toEqual({ ok: false, word: 'service-refused', detail: 'tools/call: JSON-RPC error -32602: fixture error text' });
  });

  it('signed out answers the store word and calls nothing', async () => {
    expect(await session.callTool('atlassian', 'tool-0', {}, Date.now())).toEqual({ ok: false, word: 'service-signed-out' });
    expect(calls()).toBe(0);
  });
});

// ─── The final whole-branch review's fixes ─────────────────────────────────────────────────────────────────────

const heldAccess = (): string => oauth.secrets().filter((x) => x.startsWith('fixture-access-')).at(-1)!;
const forgetAtService = async (token: string): Promise<void> => {
  await fetch(`${oauth.url}/revoke`, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }).toString(),
  });
};
const revokedAtService = (): string[] => oauth.requests.filter((q) => q.path === '/revoke').map((q) => new URLSearchParams(q.body).get('token') ?? '');
const rpcs = (): (string | null)[] => mcp.requests.map((r) => r.rpc);

describe('M7: the tokens are measured on the injected clock, never the adapter\'s own', () => {
  it("a sign-in's expiry is the composition's clock plus the token's lifetime", async () => {
    const fixed = 1_700_000_000_000;
    const s = build(undefined, { now: () => fixed });
    await signIn(s);
    expect(s.view('atlassian').expiresAt).toBe(fixed + 3_600_000);
  });
});

describe('M9: sign-out reads the tokens on the service chain', () => {
  it('a refresh racing the sign-out has its rotated refresh token revoked, never the spent one', async () => {
    const h = heldAt('refresh');
    const s = build(h.wrap);
    await signIn(s);
    const spent = refreshTokens().at(-1)!;
    const first = await s.access('atlassian', Date.now());
    if (!('token' in first)) throw new Error('no access token');
    // A forced refresh (a 401's) holds the chain, waiting at the token endpoint.
    const racing = s.access('atlassian', Date.now(), { refused: first.token });
    await h.began;
    const signing = s.signOut('atlassian');
    h.release();
    expect('token' in (await racing)).toBe(true);
    const rotated = refreshTokens().at(-1)!;
    expect(rotated).not.toBe(spent);
    expect(await signing).toEqual({ ok: true, signedOut: true, revoked: { refresh: 'revoked', access: 'revoked' } });
    const revoked = revokedAtService();
    expect(revoked).toContain(rotated);
    expect(revoked).not.toContain(spent);
    expect(s.view('atlassian').state).toBe('signed-out');
  });
});

describe("M4: the MCP session is dropped when the token changes and on sign-out", () => {
  it('a 401 and its refresh: the retry initializes a new MCP session with the new token', async () => {
    await signIn();
    expect((await session.callTool('atlassian', 'tool-0', {}, Date.now())).ok).toBe(true);
    await forgetAtService(heldAccess());
    mcp.requests.length = 0;
    expect((await session.callTool('atlassian', 'tool-0', {}, Date.now())).ok).toBe(true);
    expect(rpcs()).toEqual(['tools/call', 'initialize', 'notifications/initialized', 'tools/call']);
  });

  it('a sign-out drops it: the next sign-in initializes anew', async () => {
    await signIn();
    expect((await session.callTool('atlassian', 'tool-0', {}, Date.now())).ok).toBe(true);
    expect((await session.signOut('atlassian')).ok).toBe(true);
    mcp.requests.length = 0;
    await signIn();
    // The discovery's metadata reads reach this origin too; the first JSON-RPC request is a new initialize.
    expect(rpcs().filter((r) => r !== null)[0]).toBe('initialize');
  });
});

describe('I2: one budget per passthrough answer, and the live catalog fetch', () => {
  it(`an act still running at ${PASSTHROUGH_ANSWER_BUDGET_MS} ms answers service-unreachable then, and its signal is aborted`, async () => {
    expect(PASSTHROUGH_ANSWER_BUDGET_MS).toBe(25_000);
    await signIn();
    let signal: AbortSignal | undefined;
    const stalled: McpRemote = {
      listTools: () => new Promise(() => undefined),
      callTool: (_row, _token, _name, _args, s) => { signal = s; return new Promise(() => undefined); },
      forget: () => undefined,
    };
    const s = build(undefined, { mcp: stalled });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      let settled = false;
      const answer = s.callTool('atlassian', 'tool-0', {}, Date.now());
      void answer.then(() => { settled = true; });
      await vi.advanceTimersByTimeAsync(PASSTHROUGH_ANSWER_BUDGET_MS - 1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(settled).toBe(true);
      expect(await answer).toEqual({ ok: false, word: 'service-unreachable', detail: "no answer within the gateway's 25 s budget" });
      expect(signal?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it(`liveCatalog: one fetch per service at a time, and none for ${CATALOG_RETRY_AFTER_MS} ms after a failed one (T7-4)`, async () => {
    await signIn();
    let clock = Date.now();
    const s = build(undefined, { now: () => clock });
    mcp.set({ mode: 'forbidden' });
    mcp.requests.length = 0;
    const a = s.liveCatalog('atlassian', clock);
    const b = s.liveCatalog('atlassian', clock);
    expect([a.kind, b.kind]).toEqual(['started', 'joined']);
    if (a.kind === 'held' || b.kind === 'held') throw new Error('unexpected held');
    expect(b.done).toBe(a.done);
    expect(await a.done).toMatchObject({ ok: false, word: 'service-refused' });
    const asked = mcp.requests.length;
    expect(asked).toBeGreaterThan(0);
    expect(s.liveCatalog('atlassian', clock).kind).toBe('held');
    clock += CATALOG_RETRY_AFTER_MS - 1;
    expect(s.liveCatalog('atlassian', clock).kind).toBe('held');
    expect(mcp.requests.length).toBe(asked);
    clock += 1;
    mcp.set({ mode: 'ok' });
    const c = s.liveCatalog('atlassian', clock);
    expect(c.kind).toBe('started');
    if (c.kind === 'held') throw new Error('unexpected held');
    expect(await c.done).toEqual({ ok: true, tools: 3, dropped: 0 });
    expect(mcp.requests.length).toBeGreaterThan(asked);
  });
});

describe("catalogFailed: the one record of a service's last failed catalog fetch (review 4749 F9b, I1)", () => {
  it('a failed live fetch sets it; a Check again that succeeds clears it, and the live hold with it', async () => {
    let clock = Date.now();
    const s = build(undefined, { now: () => clock });
    await signIn(s);
    expect(s.catalogFailed()).toEqual({});
    mcp.set({ mode: 'forbidden' });
    const a = s.liveCatalog('atlassian', clock);
    if (a.kind === 'held') throw new Error('unexpected held');
    expect(await a.done).toMatchObject({ ok: false, word: 'service-refused' });
    expect(s.catalogFailed()).toEqual({ atlassian: { word: 'service-refused', at: clock } });
    // A copy: changing it changes nothing the composition holds.
    s.catalogFailed()['atlassian']!.word = 'changed';
    expect(s.catalogFailed()).toEqual({ atlassian: { word: 'service-refused', at: clock } });
    clock += 1;
    mcp.set({ mode: 'ok' });
    expect(await s.check('atlassian')).toEqual({ ok: true, tools: 3, dropped: 0 });
    expect(s.catalogFailed()).toEqual({});
    // The live fetch is no longer held: the failure it waited out is gone.
    expect(s.liveCatalog('atlassian', clock).kind).toBe('started');
  });

  it('a failed Check again sets it, a failed fetch after a sign-in sets it, and a sign-out clears it', async () => {
    let clock = Date.now();
    const s = build(undefined, { now: () => clock });
    mcp.set({ mode: 'forbidden' });
    await signIn(s);   // the sign-in's own fetch fails
    expect(s.catalogFailed()).toEqual({ atlassian: { word: 'service-refused', at: clock } });
    // The one record holds the live fetch too, whichever fetch failed.
    expect(s.liveCatalog('atlassian', clock).kind).toBe('held');
    clock += 5;
    expect(await s.check('atlassian')).toMatchObject({ ok: false, word: 'service-refused' });
    expect(s.catalogFailed()).toEqual({ atlassian: { word: 'service-refused', at: clock } });
    expect((await s.signOut('atlassian')).ok).toBe(true);
    expect(s.catalogFailed()).toEqual({});
    // And a sign-in whose own fetch succeeds leaves none.
    mcp.set({ mode: 'ok' });
    await signIn(s);
    expect(s.catalogFailed()).toEqual({});
  });
});
