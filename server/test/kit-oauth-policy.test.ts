// Kit W5, Task 2 (plan docs/superpowers/plans/2026-12-02-kit-w5-oauth.md): the console sign-in's pure decisions. The
// server is an OAuth 2.1 client of a remote MCP service: it reads the service's RFC 8414 metadata, registers itself
// (RFC 7591), sends the operator to the authorization endpoint with PKCE S256 (RFC 7636) and a resource indicator
// (RFC 8707), takes the callback (or the pasted address) back, reads the token answer and decides when to refresh. The
// randomness, the digest and the clock are injected; here they are fixed bytes, the real sha256 and fixed times. Every
// fixture secret is made here, and the refusals' words and details are scanned for it.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GATEWAY_SERVICES, type PassthroughRow } from '../../shared/gateway.js';
import { KIT_OAUTH_REFUSALS } from '../../shared/refusal.js';
import {
  authorizeUrl, authServerMetadataUrl, callbackRedirectUri, callbackVerdict, metadataVerdict, PASTE_REDIRECT_URI, pastedCallback,
  pkcePair, refreshVerdict, registrationAnswerOf, registrationBody, resourceMetadataUrls, resourceMetadataVerdict, tokenAnswerOf, tokenErrorOf,
  tokenRefreshDue, CATALOG_RETRY_AFTER_MS, FLOW_LIFE_MS, REFRESH_MARGIN_MS, catalogFetchHeld, type OAuthMeta, type PendingFlow,
} from '../src/kit/oauthPolicy.js';

const sha256 = (s: string): Uint8Array => new Uint8Array(createHash('sha256').update(s).digest());

const row: PassthroughRow = (() => {
  const r = GATEWAY_SERVICES.atlassian;
  if (r.kind !== 'passthrough') throw new Error('atlassian is a passthrough row');
  return r;
})();
const ISSUER = row.issuer;

/** Metadata a well-behaved authorisation server answers, on the issuer's own origin. */
const goodMeta = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  issuer: ISSUER,
  authorization_endpoint: `${ISSUER}/v1/authorize`,
  token_endpoint: `${ISSUER}/v1/token`,
  registration_endpoint: `${ISSUER}/v1/register`,
  response_types_supported: ['code'],
  code_challenge_methods_supported: ['S256'],
  ...over,
});

const refused = (raw: unknown): string => {
  const v = metadataVerdict(raw, row);
  if (v.ok) throw new Error('expected a refusal');
  expect(v.word).toBe('oauth-metadata-refused');
  expect(v.detail.length).toBeGreaterThan(0);
  return v.detail;
};

describe('metadataVerdict (RFC 8414)', () => {
  it('accepts metadata on the issuer origin, with code and S256', () => {
    const v = metadataVerdict(goodMeta(), row);
    expect(v).toEqual({
      ok: true,
      meta: {
        issuer: ISSUER, authorization: `${ISSUER}/v1/authorize`, token: `${ISSUER}/v1/token`,
        registration: `${ISSUER}/v1/register`, revocation: null,
      },
    });
  });

  it('accepts metadata that offers no registration endpoint: registration is null (the registration step refuses later)', () => {
    const raw = goodMeta();
    delete raw.registration_endpoint;
    const v = metadataVerdict(raw, row);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.meta.registration).toBeNull();
  });

  it('carries a revocation endpoint on the issuer origin', () => {
    const v = metadataVerdict(goodMeta({ revocation_endpoint: `${ISSUER}/v1/revoke` }), row);
    expect(v.ok && v.meta.revocation).toBe(`${ISSUER}/v1/revoke`);
  });

  it('refuses a token endpoint on another origin', () => {
    expect(refused(goodMeta({ token_endpoint: 'https://other.example/v1/token' }))).toMatch(/token_endpoint/);
  });

  it('refuses an endpoint on another scheme or port of the same host', () => {
    expect(refused(goodMeta({ authorization_endpoint: 'http://mcp.atlassian.com/v1/authorize' }))).toMatch(/authorization_endpoint/);
    expect(refused(goodMeta({ authorization_endpoint: 'https://mcp.atlassian.com:8443/v1/authorize' }))).toMatch(/authorization_endpoint/);
  });

  it('accepts the default port written out (the origin is compared, not the text)', () => {
    expect(metadataVerdict(goodMeta({ token_endpoint: 'https://mcp.atlassian.com:443/v1/token' }), row).ok).toBe(true);
  });

  it('refuses a registration or revocation endpoint on another origin', () => {
    expect(refused(goodMeta({ registration_endpoint: 'https://other.example/register' }))).toMatch(/registration_endpoint/);
    expect(refused(goodMeta({ revocation_endpoint: 'https://other.example/revoke' }))).toMatch(/revocation_endpoint/);
  });

  it('refuses an endpoint carrying a user or a password, though its origin is the issuer\'s', () => {
    // Built through URL's setters, so no user-at-host literal sits in the tree (topology-clean's email class reads one as an
    // address).
    const withCredentials = (path: string, user: string, pw: string): string => {
      const u = new URL(`${ISSUER}${path}`);
      u.username = user;
      u.password = pw;
      return u.toString();
    };
    expect(refused(goodMeta({ token_endpoint: withCredentials('/v1/token', 'user', 'pw') }))).toMatch(/token_endpoint/);
    expect(refused(goodMeta({ authorization_endpoint: withCredentials('/v1/authorize', 'user', '') }))).toMatch(/authorization_endpoint/);
    expect(refused(goodMeta({ registration_endpoint: withCredentials('/v1/register', '', 'pw') }))).toMatch(/registration_endpoint/);
  });

  it('refuses when the issuer\'s origin is opaque, so an opaque endpoint cannot match it', () => {
    const opaque = { issuer: 'data:text/plain,issuer' };
    const raw = goodMeta({ issuer: opaque.issuer, authorization_endpoint: 'data:text/plain,a', token_endpoint: 'data:text/plain,t',
      registration_endpoint: undefined });
    const v = metadataVerdict(raw, opaque);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.detail).toMatch(/issuer/);
  });

  it('refuses an endpoint that does not parse, is not a string, or carries a fragment', () => {
    expect(refused(goodMeta({ token_endpoint: 'not a url' }))).toMatch(/token_endpoint/);
    expect(refused(goodMeta({ token_endpoint: 42 }))).toMatch(/token_endpoint/);
    expect(refused(goodMeta({ authorization_endpoint: undefined }))).toMatch(/authorization_endpoint/);
    expect(refused(goodMeta({ registration_endpoint: null }))).toMatch(/registration_endpoint/);
    expect(refused(goodMeta({ token_endpoint: `${ISSUER}/v1/token#x` }))).toMatch(/token_endpoint/);
  });

  it("refuses an issuer that is not the row's, exactly", () => {
    expect(refused(goodMeta({ issuer: 'https://other.example' }))).toMatch(/issuer/);
    expect(refused(goodMeta({ issuer: `${ISSUER}/` }))).toMatch(/issuer/);
    expect(refused(goodMeta({ issuer: undefined }))).toMatch(/issuer/);
  });

  it('refuses metadata offering only plain, or no PKCE method at all', () => {
    expect(refused(goodMeta({ code_challenge_methods_supported: ['plain'] }))).toMatch(/S256/);
    expect(refused(goodMeta({ code_challenge_methods_supported: undefined }))).toMatch(/S256/);
    expect(refused(goodMeta({ code_challenge_methods_supported: 'S256' }))).toMatch(/S256/);
  });

  it('refuses metadata without the code response type', () => {
    expect(refused(goodMeta({ response_types_supported: ['token'] }))).toMatch(/code/);
    expect(refused(goodMeta({ response_types_supported: undefined }))).toMatch(/code/);
  });

  it('refuses an answer that is not an object', () => {
    for (const raw of [null, undefined, 'x', 3, [goodMeta()]]) refused(raw);
  });

  it('takes the issuer from the row it is handed (a fixture issuer on a loopback origin)', () => {
    const fixture = { issuer: 'http://127.0.0.1:40123' };
    const raw = goodMeta({
      issuer: fixture.issuer, authorization_endpoint: `${fixture.issuer}/a`, token_endpoint: `${fixture.issuer}/t`,
      registration_endpoint: `${fixture.issuer}/r`,
    });
    expect(metadataVerdict(raw, fixture).ok).toBe(true);
    expect(metadataVerdict(goodMeta(), fixture).ok).toBe(false);
  });
});

describe('the discovery addresses (RFC 9728, RFC 8414)', () => {
  it('the resource metadata is asked at the MCP path first, then at the origin alone', () => {
    expect(resourceMetadataUrls(row.mcpUrl)).toEqual([
      'https://mcp.atlassian.com/.well-known/oauth-protected-resource/v1/mcp',
      'https://mcp.atlassian.com/.well-known/oauth-protected-resource',
    ]);
  });
  it('an MCP URL at the origin root is asked once; its query and fragment are not carried', () => {
    expect(resourceMetadataUrls('http://127.0.0.1:4100/')).toEqual(['http://127.0.0.1:4100/.well-known/oauth-protected-resource']);
    expect(resourceMetadataUrls('http://127.0.0.1:4100/mcp?x=1#y')).toEqual([
      'http://127.0.0.1:4100/.well-known/oauth-protected-resource/mcp',
      'http://127.0.0.1:4100/.well-known/oauth-protected-resource',
    ]);
  });
  it('an MCP URL that does not parse has no address', () => {
    expect(resourceMetadataUrls('not a url')).toBeNull();
  });
  it('the authorisation server metadata sits at the issuer origin, the issuer path after the well-known name', () => {
    expect(authServerMetadataUrl(ISSUER)).toBe('https://mcp.atlassian.com/.well-known/oauth-authorization-server');
    expect(authServerMetadataUrl('http://127.0.0.1:4100')).toBe('http://127.0.0.1:4100/.well-known/oauth-authorization-server');
    expect(authServerMetadataUrl('https://as.example/tenant-a')).toBe('https://as.example/.well-known/oauth-authorization-server/tenant-a');
    expect(authServerMetadataUrl('nope')).toBeNull();
  });
});

describe('resourceMetadataVerdict (RFC 9728)', () => {
  it("passes when the first authorisation server is the row's issuer, exactly", () => {
    expect(resourceMetadataVerdict({ resource: row.mcpUrl, authorization_servers: [ISSUER, 'https://other.example'] }, row)).toEqual({ ok: true });
  });
  it('refuses another first server, a missing or empty list, a non-string, or an answer that is not an object', () => {
    for (const raw of [
      { authorization_servers: ['https://other.example', ISSUER] },
      { authorization_servers: [`${ISSUER}/`] },
      { authorization_servers: [] },
      { authorization_servers: [7] },
      { authorization_servers: ISSUER },
      {},
      [ISSUER],
      null,
      'x',
    ]) {
      const v = resourceMetadataVerdict(raw, row);
      expect(v.ok).toBe(false);
      if (!v.ok) {
        expect(v.word).toBe('oauth-metadata-refused');
        expect(v.detail).not.toContain('other.example');
      }
    }
  });
});

describe('registrationAnswerOf (RFC 7591)', () => {
  const ID = 'fixture-client-3d1a';
  const SECRET = 'fixture-client-secret-77b0';
  it('reads the client id, and a client secret when one was issued', () => {
    expect(registrationAnswerOf({ client_id: ID })).toEqual({ clientId: ID, clientSecret: null });
    expect(registrationAnswerOf({ client_id: ID, client_secret: SECRET })).toEqual({ clientId: ID, clientSecret: SECRET });
  });
  it('is null without a non-empty string client id, or with a malformed secret', () => {
    for (const raw of [{}, { client_id: '' }, { client_id: 4 }, { client_id: ID, client_secret: 9 }, { client_id: ID, client_secret: '' }, null, [ID]]) {
      expect(registrationAnswerOf(raw)).toBeNull();
    }
  });
});

describe('tokenErrorOf (RFC 6749 §5.2)', () => {
  it('invalid_grant is its own word; invalid_client and unauthorized_client are client-refused; the other §5.2 codes are request-refused; any other error string is other', () => {
    expect(tokenErrorOf({ error: 'invalid_grant' })).toBe('invalid-grant');
    expect(tokenErrorOf({ error: 'invalid_grant', error_description: 'expired' })).toBe('invalid-grant');
    expect(tokenErrorOf({ error: 'invalid_client' })).toBe('client-refused');
    expect(tokenErrorOf({ error: 'unauthorized_client' })).toBe('client-refused');
    expect(tokenErrorOf({ error: 'invalid_request' })).toBe('request-refused');
    expect(tokenErrorOf({ error: 'invalid_scope' })).toBe('request-refused');
    expect(tokenErrorOf({ error: 'unsupported_grant_type' })).toBe('request-refused');
    for (const error of ['too_many_requests', 'temporarily_unavailable', 'server_error', 'access_denied', 'INVALID_REQUEST']) {
      expect(tokenErrorOf({ error })).toBe('other');
    }
  });
  it('is null for an answer that is no OAuth error answer', () => {
    for (const raw of [{}, { error: '' }, { error: 5 }, null, 'invalid_grant', ['invalid_grant']]) expect(tokenErrorOf(raw)).toBeNull();
  });
});

describe('refreshVerdict (the refresh answer, as the sign-in store takes it)', () => {
  const NOW = 1_764_633_600_000;
  const ACCESS = 'fixture-access-5b20c1';
  const good = { access_token: ACCESS, token_type: 'Bearer', expires_in: 60 };
  it('a 200 with a token answer is the new tokens', () => {
    expect(refreshVerdict({ status: 200, json: good }, NOW)).toEqual({ access: ACCESS, refresh: null, expiresAt: NOW + 60_000 });
  });
  it('a 200 that is no token answer, or an answer that could not be read, is unreachable', () => {
    expect(refreshVerdict({ status: 200, json: { token_type: 'Bearer' } }, NOW)).toBe('unreachable');
    expect(refreshVerdict({ status: 200, unreadable: 'not-json' }, NOW)).toBe('unreachable');
    expect(refreshVerdict({ status: 200, unreadable: 'over-cap' }, NOW)).toBe('unreachable');
  });
  it('invalid_client and unauthorized_client in a 4xx are client-refused (a 401 invalid_client included); the other §5.2 codes in a 4xx are refresh-refused', () => {
    expect(refreshVerdict({ status: 400, json: { error: 'invalid_grant' } }, NOW)).toBe('invalid-grant');
    expect(refreshVerdict({ status: 400, json: { error: 'invalid_client' } }, NOW)).toBe('client-refused');
    expect(refreshVerdict({ status: 401, json: { error: 'invalid_client' } }, NOW)).toBe('client-refused');
    expect(refreshVerdict({ status: 400, json: { error: 'unauthorized_client' } }, NOW)).toBe('client-refused');
    expect(refreshVerdict({ status: 403, json: { error: 'unauthorized_client' } }, NOW)).toBe('client-refused');
    expect(refreshVerdict({ status: 400, json: { error: 'invalid_scope' } }, NOW)).toBe('refresh-refused');
    expect(refreshVerdict({ status: 401, json: { error: 'invalid_request' } }, NOW)).toBe('refresh-refused');
    expect(refreshVerdict({ status: 400, json: { error: 'unsupported_grant_type' } }, NOW)).toBe('refresh-refused');
    // A server error stays unreachable whatever client error it names: only a 4xx refuses the client.
    expect(refreshVerdict({ status: 500, json: { error: 'invalid_client' } }, NOW)).toBe('unreachable');
  });
  it('invalid_grant counts at any status but a 200, a 408 and a 429 (the ruling on review 4749 F4: a refused refresh expires the sign-in)', () => {
    expect(refreshVerdict({ status: 401, json: { error: 'invalid_grant' } }, NOW)).toBe('invalid-grant');
    expect(refreshVerdict({ status: 403, json: { error: 'invalid_grant' } }, NOW)).toBe('invalid-grant');
    expect(refreshVerdict({ status: 500, json: { error: 'invalid_grant' } }, NOW)).toBe('invalid-grant');
    // A 200 is no error answer: one that is no token answer is unreachable, whatever it carries.
    expect(refreshVerdict({ status: 200, json: { error: 'invalid_grant' } }, NOW)).toBe('unreachable');
  });
  it('a server error, a 4xx with no OAuth error answer, or any other status is unreachable', () => {
    expect(refreshVerdict({ status: 503, json: { error: 'temporarily_unavailable' } }, NOW)).toBe('unreachable');
    expect(refreshVerdict({ status: 400, json: {} }, NOW)).toBe('unreachable');
    expect(refreshVerdict({ status: 400, unreadable: 'not-json' }, NOW)).toBe('unreachable');
    expect(refreshVerdict({ status: 204, json: good }, NOW)).toBe('unreachable');
  });
  it('a 408, a 429 or an error string §5.2 does not define is unreachable, never a refusal (review 4756 F2: a rate limit never costs a sign-in)', () => {
    expect(refreshVerdict({ status: 429, json: { error: 'too_many_requests' } }, NOW)).toBe('unreachable');
    expect(refreshVerdict({ status: 408, json: { error: 'temporarily_unavailable' } }, NOW)).toBe('unreachable');
    expect(refreshVerdict({ status: 429, json: {} }, NOW)).toBe('unreachable');
    // A 408 or a 429 refuses nothing, whatever client or request error its body names.
    expect(refreshVerdict({ status: 429, json: { error: 'invalid_request' } }, NOW)).toBe('unreachable');
    expect(refreshVerdict({ status: 429, json: { error: 'invalid_client' } }, NOW)).toBe('unreachable');
    expect(refreshVerdict({ status: 408, json: { error: 'invalid_scope' } }, NOW)).toBe('unreachable');
    expect(refreshVerdict({ status: 429, json: { error: 'invalid_grant' } }, NOW)).toBe('unreachable');
    expect(refreshVerdict({ status: 408, json: { error: 'invalid_grant' } }, NOW)).toBe('unreachable');
    // An error string outside §5.2 on any other 4xx.
    for (const error of ['server_error', 'temporarily_unavailable', 'too_many_requests', 'access_denied']) {
      expect(refreshVerdict({ status: 400, json: { error } }, NOW)).toBe('unreachable');
    }
  });
});

describe('registrationBody (RFC 7591)', () => {
  it('is a public client for the one redirect URI', () => {
    expect(registrationBody('https://console.example/api/kit/oauth/callback')).toEqual({
      client_name: 'Overlord',
      redirect_uris: ['https://console.example/api/kit/oauth/callback'],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    });
  });
});

describe('the redirect URIs', () => {
  it('callback mode is the origin plus the callback path, a trailing slash dropped', () => {
    expect(callbackRedirectUri('https://console.example')).toBe('https://console.example/api/kit/oauth/callback');
    expect(callbackRedirectUri('https://console.example/')).toBe('https://console.example/api/kit/oauth/callback');
  });
  it('paste mode is the fixed loopback address', () => {
    expect(PASTE_REDIRECT_URI).toBe('http://127.0.0.1:53682/callback');
  });
});

describe('pkcePair (RFC 7636)', () => {
  // RFC 7636 appendix B: these 32 octets give the verifier and challenge below.
  const RFC_OCTETS = new Uint8Array([116, 24, 223, 180, 151, 153, 224, 37, 79, 250, 96, 125, 216, 173, 187, 186, 22, 212,
    37, 77, 105, 214, 191, 240, 91, 88, 5, 88, 83, 132, 141, 121]);

  it('gives the appendix B verifier and challenge', () => {
    expect(pkcePair(RFC_OCTETS, sha256)).toEqual({
      verifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
      challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    });
  });

  it('is base64url with no padding, 43 characters each', () => {
    const p = pkcePair(new Uint8Array(32).fill(255), sha256);
    for (const s of [p.verifier, p.challenge]) {
      expect(s).toMatch(/^[A-Za-z0-9_-]{43}$/);
    }
  });

  it('takes exactly 32 random octets: fewer or more is a caller\'s error', () => {
    expect(() => pkcePair(new Uint8Array(31), sha256)).toThrow(RangeError);
    expect(() => pkcePair(new Uint8Array(33), sha256)).toThrow(RangeError);
    expect(() => pkcePair(new Uint8Array(97), sha256)).toThrow(RangeError);
  });
});

describe('authorizeUrl', () => {
  const meta: OAuthMeta = {
    issuer: ISSUER, authorization: `${ISSUER}/v1/authorize?audience=api.example`, token: `${ISSUER}/v1/token`,
    registration: null, revocation: null,
  };

  it('carries every authorization-code parameter, the resource, and the endpoint\'s own query', () => {
    const u = new URL(authorizeUrl(meta, 'client-a', PASTE_REDIRECT_URI, 'challenge-a', 'state-a', row.mcpUrl));
    expect(`${u.origin}${u.pathname}`).toBe(`${ISSUER}/v1/authorize`);
    const q = Object.fromEntries(u.searchParams);
    expect(q).toEqual({
      audience: 'api.example',
      response_type: 'code',
      client_id: 'client-a',
      redirect_uri: PASTE_REDIRECT_URI,
      code_challenge: 'challenge-a',
      code_challenge_method: 'S256',
      state: 'state-a',
      resource: row.mcpUrl,
    });
  });

  it('overrides, never duplicates, a parameter the endpoint already carries', () => {
    const m = { ...meta, authorization: `${ISSUER}/v1/authorize?response_type=token&state=x` };
    const u = new URL(authorizeUrl(m, 'client-a', PASTE_REDIRECT_URI, 'challenge-a', 'state-a', row.mcpUrl));
    expect(u.searchParams.getAll('response_type')).toEqual(['code']);
    expect(u.searchParams.getAll('state')).toEqual(['state-a']);
  });
});

describe('callbackVerdict', () => {
  const T0 = 1_764_633_600_000;
  const VERIFIER = 'fixture-verifier-7f3a91c0';
  const CODE = 'fixture-code-b42e88d1';
  const flow = (over: Partial<PendingFlow> = {}): PendingFlow => ({
    service: 'atlassian', state: 'state-a', verifier: VERIFIER, consoleSession: 'session-a', mode: 'callback',
    redirectUri: callbackRedirectUri('https://console.example'), at: T0, used: false, ...over,
  });
  const flows = (...fs: PendingFlow[]): ReadonlyMap<string, PendingFlow> => new Map(fs.map((f) => [f.state, f]));
  /** The callback door of the atlassian service. */
  const CB = { mode: 'callback', service: 'atlassian' } as const;
  const word = (v: ReturnType<typeof callbackVerdict>): string => {
    if (v.ok) throw new Error('expected a refusal');
    expect(JSON.stringify(v)).not.toContain(VERIFIER);
    expect(JSON.stringify(v)).not.toContain(CODE);
    expect(Object.hasOwn(KIT_OAUTH_REFUSALS, v.word)).toBe(true);
    return v.word;
  };

  it('passes a fresh flow of this session with a code, and hands the flow and code back', () => {
    const f = flow();
    const v = callbackVerdict(flows(f), CB, { state: 'state-a', code: CODE }, 'session-a', T0 + 60_000);
    expect(v).toEqual({ ok: true, flow: f, code: CODE });
  });

  it('decides without mutating: the flow stays unused (the caller marks it)', () => {
    const f = flow();
    callbackVerdict(flows(f), CB, { state: 'state-a', code: CODE }, 'session-a', T0);
    expect(f.used).toBe(false);
  });

  it('an unknown or missing state is oauth-state-unknown', () => {
    expect(word(callbackVerdict(flows(flow()), CB, { state: 'state-b', code: CODE }, 'session-a', T0))).toBe('oauth-state-unknown');
    expect(word(callbackVerdict(flows(flow()), CB, { code: CODE }, 'session-a', T0))).toBe('oauth-state-unknown');
    expect(word(callbackVerdict(flows(flow()), CB, { state: '', code: CODE }, 'session-a', T0))).toBe('oauth-state-unknown');
  });

  it('a state used once is oauth-state-used the second time', () => {
    const m = new Map([['state-a', flow()]]);
    const first = callbackVerdict(m, CB, { state: 'state-a', code: CODE }, 'session-a', T0);
    expect(first.ok).toBe(true);
    if (first.ok) m.set('state-a', { ...first.flow, used: true });
    expect(word(callbackVerdict(m, CB, { state: 'state-a', code: CODE }, 'session-a', T0))).toBe('oauth-state-used');
  });

  it('a state minted for session A presented by session B is oauth-state-foreign', () => {
    expect(word(callbackVerdict(flows(flow()), CB, { state: 'state-a', code: CODE }, 'session-b', T0))).toBe('oauth-state-foreign');
  });

  it('an 11-minute-old state is oauth-state-expired; 10 minutes to the millisecond still passes', () => {
    expect(FLOW_LIFE_MS).toBe(10 * 60_000);
    expect(word(callbackVerdict(flows(flow()), CB, { state: 'state-a', code: CODE }, 'session-a', T0 + 11 * 60_000))).toBe('oauth-state-expired');
    expect(callbackVerdict(flows(flow()), CB, { state: 'state-a', code: CODE }, 'session-a', T0 + FLOW_LIFE_MS).ok).toBe(true);
  });

  it('access_denied is oauth-denied; any other provider error is oauth-exchange-refused', () => {
    expect(word(callbackVerdict(flows(flow()), CB, { state: 'state-a', error: 'access_denied' }, 'session-a', T0))).toBe('oauth-denied');
    expect(word(callbackVerdict(flows(flow()), CB, { state: 'state-a', error: 'server_error', code: CODE }, 'session-a', T0))).toBe('oauth-exchange-refused');
  });

  it('a provider error is read only after the state is found and is this session\'s', () => {
    expect(word(callbackVerdict(flows(flow()), CB, { state: 'state-b', error: 'access_denied' }, 'session-a', T0))).toBe('oauth-state-unknown');
    expect(word(callbackVerdict(flows(flow()), CB, { state: 'state-a', error: 'access_denied' }, 'session-b', T0))).toBe('oauth-state-foreign');
  });

  it('the order: used before foreign, foreign before expired', () => {
    const used = flow({ used: true });
    expect(word(callbackVerdict(flows(used), CB, { state: 'state-a', code: CODE }, 'session-b', T0))).toBe('oauth-state-used');
    expect(word(callbackVerdict(flows(flow()), CB, { state: 'state-a', code: CODE }, 'session-b', T0 + 11 * 60_000))).toBe('oauth-state-foreign');
  });

  it('a flow finishes only at its own door: another mode or service is oauth-state-unknown', () => {
    const paste = flow({ mode: 'paste', redirectUri: PASTE_REDIRECT_URI });
    // A paste flow at the callback door, a callback flow at the paste door, a flow of one service at another's door.
    expect(word(callbackVerdict(flows(paste), CB, { state: 'state-a', code: CODE }, 'session-a', T0))).toBe('oauth-state-unknown');
    expect(word(callbackVerdict(flows(flow()), { mode: 'paste', service: 'atlassian' }, { state: 'state-a', code: CODE }, 'session-a', T0)))
      .toBe('oauth-state-unknown');
    expect(word(callbackVerdict(flows(flow()), { mode: 'callback', service: 'service-b' }, { state: 'state-a', code: CODE }, 'session-a', T0)))
      .toBe('oauth-state-unknown');
    expect(callbackVerdict(flows(paste), { mode: 'paste', service: 'atlassian' }, { state: 'state-a', code: CODE }, 'session-a', T0).ok).toBe(true);
  });

  it('the door is checked before the session, so a mismatch reveals nothing (not foreign, not used)', () => {
    const door = { mode: 'paste', service: 'atlassian' } as const;
    expect(word(callbackVerdict(flows(flow()), door, { state: 'state-a', code: CODE }, 'session-b', T0))).toBe('oauth-state-unknown');
    expect(word(callbackVerdict(flows(flow({ used: true })), door, { state: 'state-a', code: CODE }, 'session-a', T0))).toBe('oauth-state-unknown');
  });

  it('a non-finite clock reads as expired (the age check fails closed)', () => {
    for (const now of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(word(callbackVerdict(flows(flow()), CB, { state: 'state-a', code: CODE }, 'session-a', now))).toBe('oauth-state-expired');
    }
  });

  it('a missing or empty code is oauth-exchange-refused', () => {
    expect(word(callbackVerdict(flows(flow()), CB, { state: 'state-a' }, 'session-a', T0))).toBe('oauth-exchange-refused');
    expect(word(callbackVerdict(flows(flow()), CB, { state: 'state-a', code: '' }, 'session-a', T0))).toBe('oauth-exchange-refused');
  });
});

describe('pastedCallback', () => {
  const CODE = 'fixture-code-c19d0e44';

  it('reads state and code from the flow\'s own loopback redirect URI', () => {
    expect(pastedCallback(`${PASTE_REDIRECT_URI}?code=${CODE}&state=state-a`)).toEqual({ state: 'state-a', code: CODE });
  });

  it('tolerates surrounding whitespace', () => {
    expect(pastedCallback(`  ${PASTE_REDIRECT_URI}?code=${CODE}&state=state-a\n`)).toEqual({ state: 'state-a', code: CODE });
  });

  it('reads a provider error, with the state when the address carries one', () => {
    expect(pastedCallback(`${PASTE_REDIRECT_URI}?error=access_denied&state=state-a`)).toEqual({ error: 'access_denied', state: 'state-a' });
    expect(pastedCallback(`${PASTE_REDIRECT_URI}?error=access_denied`)).toEqual({ error: 'access_denied' });
  });

  it('is null for any other scheme, host, port or path', () => {
    const q = `?code=${CODE}&state=state-a`;
    for (const other of [
      `https://127.0.0.1:53682/callback${q}`,
      `http://localhost:53682/callback${q}`,
      `http://127.0.0.1:53683/callback${q}`,
      `http://127.0.0.1/callback${q}`,
      `http://127.0.0.1:53682/callback/x${q}`,
      `http://127.0.0.1:53682/${q}`,
      `https://evil.example/callback${q}`,
    ]) expect(pastedCallback(other)).toBeNull();
  });

  it('is null for an address with credentials in it', () => {
    expect(pastedCallback(`http://user:pw@127.0.0.1:53682/callback?code=${CODE}&state=state-a`)).toBeNull();
  });

  it('is null for text that is no address, an address with no query, or a query missing state or code', () => {
    for (const t of ['', 'hello', CODE, PASTE_REDIRECT_URI, `${PASTE_REDIRECT_URI}?code=${CODE}`, `${PASTE_REDIRECT_URI}?state=state-a`,
      `${PASTE_REDIRECT_URI}?code=&state=state-a`]) expect(pastedCallback(t)).toBeNull();
  });

  it('is null for text past the length cap', () => {
    expect(pastedCallback(`${PASTE_REDIRECT_URI}?code=${'a'.repeat(9000)}&state=state-a`)).toBeNull();
  });

  it('compares against the paste redirect URI alone: the console callback address is refused', () => {
    const r = callbackRedirectUri('https://console.example');
    expect(pastedCallback(`${r}?code=${CODE}&state=state-a`)).toBeNull();
    expect(pastedCallback(`${PASTE_REDIRECT_URI}?code=${CODE}&state=state-a`)).toEqual({ state: 'state-a', code: CODE });
  });

  it('its answer feeds callbackVerdict as the query, at the paste door', () => {
    const p = pastedCallback(`${PASTE_REDIRECT_URI}?code=${CODE}&state=state-a`);
    expect(p).not.toBeNull();
    const f: PendingFlow = { service: 'atlassian', state: 'state-a', verifier: 'v', consoleSession: 's', mode: 'paste',
      redirectUri: PASTE_REDIRECT_URI, at: 0, used: false };
    expect(callbackVerdict(new Map([['state-a', f]]), { mode: 'paste', service: 'atlassian' }, p!, 's', 0).ok).toBe(true);
  });
});

describe('tokenAnswerOf', () => {
  const NOW = 1_764_633_600_000;
  const ACCESS = 'fixture-access-9e1f22aa';
  const REFRESH = 'fixture-refresh-04c7b3de';

  it('reads a full answer: expiresAt is now plus expires_in seconds', () => {
    expect(tokenAnswerOf({ access_token: ACCESS, token_type: 'Bearer', refresh_token: REFRESH, expires_in: 3600 }, NOW))
      .toEqual({ access: ACCESS, refresh: REFRESH, expiresAt: NOW + 3_600_000 });
  });

  it('takes the token type case-insensitively, and no refresh or expiry as null', () => {
    expect(tokenAnswerOf({ access_token: ACCESS, token_type: 'bearer' }, NOW)).toEqual({ access: ACCESS, refresh: null, expiresAt: null });
    expect(tokenAnswerOf({ access_token: ACCESS, token_type: 'BEARER' }, NOW)?.access).toBe(ACCESS);
  });

  it('is null for anything else', () => {
    for (const raw of [
      null, undefined, 'x', [ACCESS],
      {},
      { access_token: '', token_type: 'Bearer' },
      { access_token: 7, token_type: 'Bearer' },
      { access_token: ACCESS },
      { access_token: ACCESS, token_type: 'mac' },
      { access_token: ACCESS, token_type: 'Bearer', refresh_token: 5 },
      { access_token: ACCESS, token_type: 'Bearer', refresh_token: '' },
      { access_token: ACCESS, token_type: 'Bearer', expires_in: 0 },
      { access_token: ACCESS, token_type: 'Bearer', expires_in: -1 },
      { access_token: ACCESS, token_type: 'Bearer', expires_in: '3600' },
      { access_token: ACCESS, token_type: 'Bearer', expires_in: Number.POSITIVE_INFINITY },
      { access_token: ACCESS, token_type: 'Bearer', expires_in: Number.NaN },
      { access_token: ACCESS, token_type: 'Bearer', expires_in: 1e306 },
    ]) expect(tokenAnswerOf(raw, NOW)).toBeNull();
  });
});

describe('tokenRefreshDue', () => {
  const NOW = 1_764_633_600_000;
  it('is due under 60 s left, and when already expired', () => {
    expect(REFRESH_MARGIN_MS).toBe(60_000);
    expect(tokenRefreshDue(NOW + 59_999, NOW)).toBe(true);
    expect(tokenRefreshDue(NOW - 1, NOW)).toBe(true);
  });
  it('is not due at 60 s or more left', () => {
    expect(tokenRefreshDue(NOW + 60_000, NOW)).toBe(false);
    expect(tokenRefreshDue(NOW + 3_600_000, NOW)).toBe(false);
  });
  it('a token with no expiry is never due', () => {
    expect(tokenRefreshDue(null, NOW)).toBe(false);
  });
});

describe('catalogFetchHeld (final review T7-4)', () => {
  const NOW = 1_764_633_600_000;
  it('holds a live catalog fetch for 60 s after a failed one, and never when none failed', () => {
    expect(CATALOG_RETRY_AFTER_MS).toBe(60_000);
    expect(catalogFetchHeld(null, NOW)).toBe(false);
    expect(catalogFetchHeld(NOW, NOW)).toBe(true);
    expect(catalogFetchHeld(NOW - 59_999, NOW)).toBe(true);
    expect(catalogFetchHeld(NOW - 60_000, NOW)).toBe(false);
  });
});
