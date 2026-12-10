// Kit W5, Task 4 (plan docs/superpowers/plans/2026-12-02-kit-w5-oauth.md): the OAuth HTTP adapter (L3) against the loopback
// fixture authorisation server, through the real global `fetch`. Discovery (RFC 9728 then RFC 8414), dynamic registration, the
// code exchange with PKCE, refresh with rotation, best-effort revocation. Every call has its own deadline, never follows a
// redirect (Review Focus 3: the redirect target records no request), caps its answer at 256 KiB and reads JSON only. Every
// code, verifier and token is minted here or by the fixture, and every answer and console line is scanned for it.
import { createHash, randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KIT_OAUTH_REFUSALS } from '../../shared/refusal.js';
import { oauthHttp, OAUTH_ANSWER_CAP_BYTES, OAUTH_USER_AGENT } from '../src/kit/oauthHttp.js';
import { pkcePair, registrationBody, type OAuthMeta } from '../src/kit/oauthPolicy.js';
import { start, type OAuthFixture } from './fixtures/oauthFixtureServer.js';

const sha256 = (s: string): Uint8Array => new Uint8Array(createHash('sha256').update(s).digest());
const REDIRECT = 'http://127.0.0.1:53682/callback';
/** The caller's clock (final review M7): the adapter reads no clock of its own, so a token's expiry is this plus its lifetime. */
const NOW = 1_700_000_000_000;

let fx: OAuthFixture;
let lines: string[];
const answers: unknown[] = [];
/** Every verifier this file made. */
const verifiers: string[] = [];

beforeEach(async () => {
  fx = await start();
  lines = [];
  for (const k of ['log', 'warn', 'error', 'info', 'debug'] as const) {
    vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
  }
});

afterEach(async () => {
  // Nothing the adapter answered, and no console line, holds a fixture code, verifier or token. A token answer is the one
  // place a token belongs, so the ok answers of exchange and refresh are left out of `answers` by the tests themselves.
  const text = JSON.stringify(answers) + lines.join('\n');
  for (const s of [...fx.secrets(), ...verifiers]) expect(text).not.toContain(s);
  answers.length = 0;
  vi.restoreAllMocks();
  await fx.close();
});

const rowOf = (f: OAuthFixture) => ({ mcpUrl: f.mcpUrl, issuer: f.issuer });
const keep = <T>(a: T): T => {
  answers.push(a);
  return a;
};
const paths = (): string[] => fx.requests.map((r) => r.path);

async function metaOf(http = oauthHttp(fetch)): Promise<OAuthMeta> {
  const d = await http.discover(rowOf(fx));
  if (!d.ok) throw new Error(`discovery refused: ${d.detail}`);
  return d.meta;
}

/** Register, then send the browser to authorize as a person would (a manual-redirect fetch), and read the code it lands with. */
async function signInCode(http = oauthHttp(fetch)): Promise<{ meta: OAuthMeta; clientId: string; code: string; verifier: string; challenge: string }> {
  const meta = await metaOf(http);
  const reg = await http.register(meta, registrationBody(REDIRECT));
  if (!reg.ok) throw new Error(`registration refused: ${reg.detail}`);
  const { verifier, challenge } = pkcePair(new Uint8Array(randomBytes(32)), sha256);
  verifiers.push(verifier);
  const u = new URL(meta.authorization);
  for (const [k, v] of Object.entries({
    response_type: 'code', client_id: reg.clientId, redirect_uri: REDIRECT, code_challenge: challenge,
    code_challenge_method: 'S256', state: 'state-1', resource: fx.mcpUrl,
  })) u.searchParams.set(k, v);
  const res = await fetch(u, { redirect: 'manual' });
  expect(res.status).toBe(302);
  const back = new URL(res.headers.get('location')!);
  return { meta, clientId: reg.clientId, code: back.searchParams.get('code')!, verifier, challenge };
}

describe('discover', () => {
  it('reads RFC 9728 at the MCP path, then RFC 8414 at the issuer', async () => {
    fx.set({ resourceMetadata: 'path' });
    const d = keep(await oauthHttp(fetch).discover(rowOf(fx)));
    expect(d).toEqual({
      ok: true,
      meta: { issuer: fx.issuer, authorization: `${fx.url}/authorize`, token: `${fx.url}/token`, registration: `${fx.url}/register`, revocation: `${fx.url}/revoke` },
    });
    expect(paths()).toEqual(['/.well-known/oauth-protected-resource/v1/mcp', '/.well-known/oauth-authorization-server']);
  });

  it('a 404 at the MCP path falls back to the origin root', async () => {
    fx.set({ resourceMetadata: 'root' });
    expect(keep(await oauthHttp(fetch).discover(rowOf(fx))).ok).toBe(true);
    expect(paths()).toEqual([
      '/.well-known/oauth-protected-resource/v1/mcp', '/.well-known/oauth-protected-resource', '/.well-known/oauth-authorization-server',
    ]);
  });

  it('no RFC 9728 answer at all (Atlassian, measured) is no error: RFC 8414 alone', async () => {
    fx.set({ resourceMetadata: 'none' });
    const d = keep(await oauthHttp(fetch).discover(rowOf(fx)));
    expect(d.ok).toBe(true);
    expect(paths()).toEqual([
      '/.well-known/oauth-protected-resource/v1/mcp', '/.well-known/oauth-protected-resource', '/.well-known/oauth-authorization-server',
    ]);
  });

  it("a resource naming another authorisation server first is oauth-metadata-refused, and that server's metadata is never asked", async () => {
    fx.set({ resourceMetadata: 'path', authorizationServers: ['http://127.0.0.1:9/elsewhere', fx.issuer] });
    const d = keep(await oauthHttp(fetch).discover(rowOf(fx)));
    expect(d).toMatchObject({ ok: false, word: 'oauth-metadata-refused' });
    expect(paths()).toEqual(['/.well-known/oauth-protected-resource/v1/mcp']);
  });

  it("metadata whose issuer is not the row's is refused by the verdict", async () => {
    fx.set({ metadataOverride: { issuer: 'http://127.0.0.1:9' } });
    const d = keep(await oauthHttp(fetch).discover(rowOf(fx)));
    expect(d).toMatchObject({ ok: false, word: 'oauth-metadata-refused' });
    if (!d.ok) expect(d.detail).not.toContain('127.0.0.1:9');
  });

  it('a resource metadata answer other than 200 or 404 is refused, its step and status named', async () => {
    fx.set({ resourceMetadata: 'path', modes: { 'resource-metadata': 'not-json' } });
    const d = keep(await oauthHttp(fetch).discover(rowOf(fx)));
    expect(d).toMatchObject({ ok: false, word: 'oauth-metadata-refused' });
    if (!d.ok) expect(d.detail).toMatch(/resource metadata.*200.*not JSON/);
  });

  it('a metadata answer that redirects is refused and the redirect target records no request', async () => {
    fx.set({ modes: { metadata: 'redirect' } });
    const d = keep(await oauthHttp(fetch).discover(rowOf(fx)));
    expect(d).toMatchObject({ ok: false, word: 'oauth-metadata-refused' });
    if (!d.ok) expect(d.detail).toMatch(/302/);
    expect(paths()).not.toContain(fx.redirectTargetPath);
  });

  it('a metadata answer that is not 200 is refused with its status', async () => {
    fx.set({ metadataOverride: {} });
    const http = oauthHttp(fetch);
    const d = keep(await http.discover({ mcpUrl: fx.mcpUrl, issuer: `${fx.url}/no-such-tenant` }));
    expect(d).toMatchObject({ ok: false, word: 'oauth-metadata-refused' });
    if (!d.ok) expect(d.detail).toMatch(/authorization server metadata: HTTP 404/);
  });

  it('every request names the generic client and asks for JSON', async () => {
    await metaOf();
    expect(OAUTH_USER_AGENT).toBe('ccrc-kit-oauth');
    for (const r of fx.requests) {
      expect(r.headers['user-agent']).toBe('ccrc-kit-oauth');
      expect(r.headers.accept).toBe('application/json');
    }
  });
});

describe('register', () => {
  it('posts the registration body as JSON and answers the client id', async () => {
    const http = oauthHttp(fetch);
    const meta = await metaOf(http);
    const reg = keep(await http.register(meta, registrationBody(REDIRECT)));
    expect(reg).toMatchObject({ ok: true, clientSecret: null });
    if (reg.ok) expect(reg.clientId).toMatch(/^fixture-client-/);
    const r = fx.requests.find((x) => x.path === '/register')!;
    expect(r.method).toBe('POST');
    expect(r.headers['content-type']).toBe('application/json');
    expect(JSON.parse(r.body)).toEqual(registrationBody(REDIRECT));
  });

  it('carries a client secret when the server issues one', async () => {
    fx.set({ clientSecret: true });
    const http = oauthHttp(fetch);
    const reg = await http.register(await metaOf(http), registrationBody(REDIRECT));
    expect(reg.ok && reg.clientSecret).toMatch(/^fixture-client-secret-/);
  });

  it('a registration answer missing client_id is oauth-registration-refused', async () => {
    fx.set({ modes: { register: 'malformed' } });
    const http = oauthHttp(fetch);
    const reg = keep(await http.register(await metaOf(http), registrationBody(REDIRECT)));
    expect(reg).toMatchObject({ ok: false, word: 'oauth-registration-refused' });
    if (!reg.ok) expect(reg.detail).toMatch(/registration: HTTP 201/);
  });

  it('a 400 from registration is oauth-registration-refused', async () => {
    fx.set({ modes: { register: 'refuse' } });
    const http = oauthHttp(fetch);
    const reg = keep(await http.register(await metaOf(http), registrationBody(REDIRECT)));
    expect(reg).toMatchObject({ ok: false, word: 'oauth-registration-refused', detail: 'registration: HTTP 400' });
  });

  it('metadata offering no registration endpoint is oauth-registration-unoffered, with no request', async () => {
    fx.set({ registration: false });
    const http = oauthHttp(fetch);
    const meta = await metaOf(http);
    const before = fx.requests.length;
    expect(keep(await http.register(meta, registrationBody(REDIRECT)))).toMatchObject({ ok: false, word: 'oauth-registration-unoffered' });
    expect(fx.requests.length).toBe(before);
  });
});

describe('exchange', () => {
  it('sends the code, the verifier, the redirect and the resource form-encoded, and answers the tokens', async () => {
    const http = oauthHttp(fetch);
    const { meta, clientId, code, verifier } = await signInCode(http);
    const x = await http.exchange(meta, clientId, code, verifier, REDIRECT, fx.mcpUrl, NOW);
    expect(x.ok).toBe(true);
    if (!x.ok) return;
    expect(x.tokens.access).toMatch(/^fixture-access-/);
    expect(x.tokens.refresh).toMatch(/^fixture-refresh-/);
    // Measured on the caller's clock, never the adapter's own (final review M7).
    expect(x.tokens.expiresAt).toBe(NOW + 3_600_000);
    expect(fx.accessLive(x.tokens.access)).toBe(true);
    const r = fx.requests.find((q) => q.path === '/token')!;
    expect(r.headers['content-type']).toBe('application/x-www-form-urlencoded');
    expect(Object.fromEntries(new URLSearchParams(r.body))).toEqual({
      grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: REDIRECT, client_id: clientId, resource: fx.mcpUrl,
    });
  });

  it('a wrong verifier is refused by the fixture and answered oauth-exchange-refused', async () => {
    const http = oauthHttp(fetch);
    const { meta, clientId, code } = await signInCode(http);
    const wrong = pkcePair(new Uint8Array(randomBytes(32)), sha256).verifier;
    verifiers.push(wrong);
    const x = keep(await http.exchange(meta, clientId, code, wrong, REDIRECT, fx.mcpUrl, NOW));
    expect(x).toEqual({ ok: false, word: 'oauth-exchange-refused', detail: 'token: HTTP 400, an OAuth error answer' });
  });

  it('a token endpoint answering a 302 is refused, and the redirect target records no request (Review Focus 3)', async () => {
    const http = oauthHttp(fetch);
    const { meta, clientId, code, verifier } = await signInCode(http);
    fx.set({ modes: { token: 'redirect' } });
    const x = keep(await http.exchange(meta, clientId, code, verifier, REDIRECT, fx.mcpUrl, NOW));
    expect(x).toEqual({ ok: false, word: 'oauth-exchange-refused', detail: 'token: HTTP 302, a redirect, not followed' });
    expect(paths()).not.toContain(fx.redirectTargetPath);
  });

  it('a token endpoint that never answers ends at the deadline', async () => {
    const http = oauthHttp(fetch, 300);
    const { meta, clientId, code, verifier } = await signInCode(http);
    fx.set({ modes: { token: 'stall' } });
    const t0 = Date.now();
    const x = keep(await http.exchange(meta, clientId, code, verifier, REDIRECT, fx.mcpUrl, NOW));
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(x).toEqual({ ok: false, word: 'oauth-exchange-refused', detail: 'token: no answer within the deadline' });
  });

  it('an answer whose body stalls after its headers ends at the deadline too', async () => {
    const http = oauthHttp(fetch, 300);
    const { meta, clientId, code, verifier } = await signInCode(http);
    fx.set({ modes: { token: 'stall-body' } });
    const t0 = Date.now();
    const x = keep(await http.exchange(meta, clientId, code, verifier, REDIRECT, fx.mcpUrl, NOW));
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(x).toEqual({ ok: false, word: 'oauth-exchange-refused', detail: 'token: no answer within the deadline' });
  });

  it('an answer past 256 KiB is refused, read no further than the cap', async () => {
    expect(OAUTH_ANSWER_CAP_BYTES).toBe(256 * 1024);
    const http = oauthHttp(fetch);
    const { meta, clientId, code, verifier } = await signInCode(http);
    fx.set({ modes: { token: 'oversize' } });
    const x = keep(await http.exchange(meta, clientId, code, verifier, REDIRECT, fx.mcpUrl, NOW));
    expect(x).toEqual({ ok: false, word: 'oauth-exchange-refused', detail: 'token: HTTP 200, the answer is over 256 KiB' });
  });

  it('a 200 that is no token answer, or is not JSON, is refused', async () => {
    const http = oauthHttp(fetch);
    const a = await signInCode(http);
    fx.set({ modes: { token: 'malformed' } });
    expect(keep(await http.exchange(a.meta, a.clientId, a.code, a.verifier, REDIRECT, fx.mcpUrl, NOW)))
      .toEqual({ ok: false, word: 'oauth-exchange-refused', detail: 'token: HTTP 200, the token answer is malformed' });
    fx.set({ modes: { token: 'not-json' } });
    expect(keep(await http.exchange(a.meta, a.clientId, a.code, a.verifier, REDIRECT, fx.mcpUrl, NOW)))
      .toEqual({ ok: false, word: 'oauth-exchange-refused', detail: 'token: HTTP 200, the answer is not JSON' });
  });

  it('a network failure is refused without the error it threw', async () => {
    const leak = 'fixture-leaky-error-41c2';
    verifiers.push(leak);
    const throwing = (async () => { throw new TypeError(`fetch failed ${leak}`); }) as unknown as typeof fetch;
    const http = oauthHttp(throwing);
    const meta: OAuthMeta = { issuer: fx.issuer, authorization: `${fx.url}/authorize`, token: `${fx.url}/token`, registration: null, revocation: null };
    const x = keep(await http.exchange(meta, 'client-a', 'code-a', 'verifier-a', REDIRECT, fx.mcpUrl, NOW));
    expect(x).toEqual({ ok: false, word: 'oauth-exchange-refused', detail: 'token: the request failed' });
    expect(keep(await http.refresh(meta, 'client-a', 'refresh-a', fx.mcpUrl, NOW))).toBe('unreachable');
  });
});

describe('refresh', () => {
  async function signedIn(http = oauthHttp(fetch)) {
    const a = await signInCode(http);
    const x = await http.exchange(a.meta, a.clientId, a.code, a.verifier, REDIRECT, fx.mcpUrl, NOW);
    if (!x.ok) throw new Error('exchange refused');
    return { ...a, tokens: x.tokens };
  }

  it('rotates: the new tokens come back, the old refresh token is then invalid-grant', async () => {
    const http = oauthHttp(fetch);
    const s = await signedIn(http);
    const r = await http.refresh(s.meta, s.clientId, s.tokens.refresh!, fx.mcpUrl, NOW + 5);
    expect(typeof r).toBe('object');
    if (typeof r !== 'object') return;
    expect(r.expiresAt).toBe(NOW + 5 + 3_600_000);
    expect(r.access).not.toBe(s.tokens.access);
    expect(r.refresh).not.toBe(s.tokens.refresh);
    const last = fx.requests.filter((q) => q.path === '/token').at(-1)!;
    expect(last.headers['content-type']).toBe('application/x-www-form-urlencoded');
    expect(Object.fromEntries(new URLSearchParams(last.body))).toEqual({
      grant_type: 'refresh_token', refresh_token: s.tokens.refresh, client_id: s.clientId, resource: fx.mcpUrl,
    });
    expect(keep(await http.refresh(s.meta, s.clientId, s.tokens.refresh!, fx.mcpUrl, NOW))).toBe('invalid-grant');
  });

  it('invalid_grant is invalid-grant; invalid_client (a 400 or a 401) is client-refused; another OAuth error is refresh-refused', async () => {
    const http = oauthHttp(fetch);
    const s = await signedIn(http);
    fx.set({ modes: { token: 'invalid-grant' } });
    expect(keep(await http.refresh(s.meta, s.clientId, s.tokens.refresh!, fx.mcpUrl, NOW))).toBe('invalid-grant');
    fx.set({ modes: { token: 'refuse' } });
    expect(keep(await http.refresh(s.meta, s.clientId, s.tokens.refresh!, fx.mcpUrl, NOW))).toBe('client-refused');
    fx.set({ modes: { token: 'refuse-401' } });
    expect(keep(await http.refresh(s.meta, s.clientId, s.tokens.refresh!, fx.mcpUrl, NOW))).toBe('client-refused');
    fx.set({ modes: { token: 'refuse-other' } });
    expect(keep(await http.refresh(s.meta, s.clientId, s.tokens.refresh!, fx.mcpUrl, NOW))).toBe('refresh-refused');
  });

  it('a redirect, a stall, an oversized or unreadable answer is unreachable, the redirect never followed', async () => {
    const http = oauthHttp(fetch, 300);
    const s = await signedIn(http);
    for (const mode of ['redirect', 'stall', 'stall-body', 'oversize', 'not-json', 'malformed'] as const) {
      fx.set({ modes: { token: mode } });
      const t0 = Date.now();
      expect(keep(await http.refresh(s.meta, s.clientId, s.tokens.refresh!, fx.mcpUrl, NOW))).toBe('unreachable');
      expect(Date.now() - t0).toBeLessThan(3000);
    }
    expect(paths()).not.toContain(fx.redirectTargetPath);
  });

  it('a closed server is unreachable', async () => {
    const http = oauthHttp(fetch);
    const s = await signedIn(http);
    const other = await start();
    const meta = { ...s.meta, token: `${other.url}/token` };
    await other.close();
    expect(keep(await http.refresh(meta, s.clientId, s.tokens.refresh!, fx.mcpUrl, NOW))).toBe('unreachable');
  });
});

describe('revoke', () => {
  it('posts the token form-encoded and answers revoked; the token is no longer live', async () => {
    const http = oauthHttp(fetch);
    const a = await signInCode(http);
    const x = await http.exchange(a.meta, a.clientId, a.code, a.verifier, REDIRECT, fx.mcpUrl, NOW);
    if (!x.ok) throw new Error('exchange refused');
    expect(keep(await http.revoke(a.meta, a.clientId, x.tokens.access))).toBe('revoked');
    expect(fx.accessLive(x.tokens.access)).toBe(false);
    const r = fx.requests.find((q) => q.path === '/revoke')!;
    expect(r.headers['content-type']).toBe('application/x-www-form-urlencoded');
    expect(Object.fromEntries(new URLSearchParams(r.body))).toEqual({ token: x.tokens.access, client_id: a.clientId });
  });

  it('no revocation endpoint is unoffered, with no request; a refusal, a redirect or a stall is failed, never thrown', async () => {
    const http = oauthHttp(fetch, 300);
    const meta = await metaOf(http);
    const before = fx.requests.length;
    expect(keep(await http.revoke({ ...meta, revocation: null }, 'client-a', 'token-a'))).toBe('unoffered');
    expect(fx.requests.length).toBe(before);
    for (const mode of ['refuse', 'redirect', 'stall'] as const) {
      fx.set({ modes: { revoke: mode } });
      expect(keep(await http.revoke(meta, 'client-a', 'token-a'))).toBe('failed');
    }
    expect(paths()).not.toContain(fx.redirectTargetPath);
  });
});

describe('the words', () => {
  it('every failure word the adapter answers is a declared sign-in word', () => {
    for (const w of ['oauth-metadata-refused', 'oauth-registration-unoffered', 'oauth-registration-refused', 'oauth-exchange-refused']) {
      expect(Object.hasOwn(KIT_OAUTH_REFUSALS, w)).toBe(true);
    }
  });
});
