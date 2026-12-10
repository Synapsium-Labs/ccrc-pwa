// Kit W5, Task 4 (plan docs/superpowers/plans/2026-12-02-kit-w5-oauth.md): a loopback OAuth 2.1 authorisation server for the
// sign-in's tests, so nothing in a test reaches a real service. Node `http` on 127.0.0.1, port 0. It serves the protected
// resource metadata (RFC 9728, at the MCP path, at the root, or not at all), the authorisation server metadata (RFC 8414),
// dynamic registration (RFC 7591), the authorize endpoint (a 302 to the registered redirect with `code` and `state`), the token
// endpoint (the code with a real S256 PKCE check, the refresh token with rotation) and revocation (RFC 7009), and records every
// request. Switches make an endpoint redirect, stall (before or after its headers), answer past 256 KiB, answer something that
// is not JSON, answer a malformed body, refuse, or answer `invalid_grant`.
//
// Every code, token and client id it mints is a distinctive string made per server (`fixture-<kind>-<random>`). The secret ones
// (codes, tokens, client secrets) and every PKCE verifier presented to it are listed by `secrets()`, so a test can scan answers
// and console lines for each one; a client id is not a secret and is not listed. Tasks 6 and 7 reuse it.
import { createHash, randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

/** The endpoints a switch can bend. */
export type OAuthFixtureEndpoint = 'resource-metadata' | 'metadata' | 'register' | 'authorize' | 'token' | 'revoke';

/** How an endpoint answers. `ok` is the endpoint's own behaviour. `redirect` is a 302 to the fixture's own `/redirect-target`
 *  (which records any request that reaches it); `stall` never sends headers; `stall-body` sends 200 headers and a first chunk,
 *  then nothing; `oversize` streams a JSON answer past 256 KiB with no length header; `not-json` answers 200 `text/html`;
 *  `malformed` answers 200 JSON missing the field the endpoint must carry; `refuse` answers 400 with an OAuth error other than
 *  `invalid_grant` (`invalid_client` at the token and revocation endpoints); `invalid-grant` answers 400 `invalid_grant` (the
 *  token endpoint); `deny` makes authorize redirect back with `error=access_denied`. At the token endpoint alone (review 4749
 *  F4): `refuse-401` answers 401 `invalid_client` (a client the service deleted), and `refuse-other` answers 400
 *  `invalid_scope`, an error that names neither the grant nor the client. Also at the token endpoint alone (review 4756 F2):
 *  `rate-limited` answers 429 `{"error":"too_many_requests"}`, and `timeout-408` answers 408
 *  `{"error":"temporarily_unavailable"}`; `rate-limited-invalid-grant` answers 429 `{"error":"invalid_grant"}` (review 4760: a
 *  rate limit that names the grant still costs no sign-in). */
export type OAuthFixtureMode = 'ok' | 'redirect' | 'stall' | 'stall-body' | 'oversize' | 'not-json' | 'malformed' | 'refuse' | 'invalid-grant' | 'deny'
  | 'refuse-401' | 'refuse-other' | 'rate-limited' | 'timeout-408' | 'rate-limited-invalid-grant';

export interface OAuthFixtureSwitches {
  /** Per-endpoint answer modes; an endpoint not named answers `ok`. */
  modes?: Partial<Record<OAuthFixtureEndpoint, OAuthFixtureMode>>;
  /** Where the protected resource metadata is served: at the MCP path, at the origin root, or nowhere (Atlassian: measured). */
  resourceMetadata?: 'path' | 'root' | 'none';
  /** The resource metadata's `authorization_servers`; the fixture's issuer alone when not set. */
  authorizationServers?: unknown;
  /** Fields laid over the RFC 8414 metadata (a wrong issuer, an endpoint on another origin, a field removed by `undefined`). */
  metadataOverride?: Record<string, unknown>;
  /** Whether the metadata offers a registration endpoint and a revocation endpoint (both by default). */
  registration?: boolean;
  revocation?: boolean;
  /** Whether registration issues a client secret (none by default: a public client). */
  clientSecret?: boolean;
  /** The access token's lifetime in seconds (3600 by default); null answers no `expires_in`. */
  tokenLifetimeS?: number | null;
}

export interface OAuthFixtureRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  headers: http.IncomingHttpHeaders;
  body: string;
}

export interface OAuthFixtureOptions extends OAuthFixtureSwitches {
  /** The MCP URL's path on this server (`/v1/mcp` by default, Atlassian's shape). */
  mcpPath?: string;
}

export interface OAuthFixture {
  /** `http://127.0.0.1:<port>`. */
  url: string;
  /** The issuer: the server's own origin. */
  issuer: string;
  /** The MCP URL the resource metadata describes (the origin and `mcpPath`). */
  mcpUrl: string;
  /** The redirect switch's target on this server: any request reaching it is recorded under this path. */
  redirectTargetPath: string;
  /** Every request received, in order. */
  requests: OAuthFixtureRequest[];
  /** Lay switches over the current ones (modes merge per endpoint). */
  set(switches: OAuthFixtureSwitches): void;
  /** Every code, access token, refresh token and client secret minted so far, and every verifier presented. */
  secrets(): string[];
  /** True when the access token is one this server issued and has not revoked or rotated away. */
  accessLive(token: string): boolean;
  close(): Promise<void>;
}

const CAP_PAST = 300 * 1024;

const json = (res: http.ServerResponse, status: number, body: unknown, headers: http.OutgoingHttpHeaders = {}): void => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
};

const s256 = (verifier: string): string => createHash('sha256').update(verifier).digest('base64url');

interface CodeGrant { clientId: string; redirectUri: string; challenge: string; resource: string | null; used: boolean }

/** Start a fixture server on 127.0.0.1, port 0. */
export async function start(opts: OAuthFixtureOptions = {}): Promise<OAuthFixture> {
  const { mcpPath = '/v1/mcp', ...initial } = opts;
  let sw: OAuthFixtureSwitches = { resourceMetadata: 'none', registration: true, revocation: true, clientSecret: false, tokenLifetimeS: 3600, ...initial, modes: { ...initial.modes } };
  const requests: OAuthFixtureRequest[] = [];
  const secrets: string[] = [];
  const presented: string[] = [];
  const mint = (kind: string, secret = true): string => {
    const v = `fixture-${kind}-${randomUUID()}`;
    if (secret) secrets.push(v);
    return v;
  };
  const clients = new Map<string, { redirectUris: string[] }>();
  const codes = new Map<string, CodeGrant>();
  const liveAccess = new Set<string>();
  const liveRefresh = new Map<string, { clientId: string; resource: string | null }>();

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const u = new URL(req.url ?? '/', 'http://127.0.0.1');
      const body = Buffer.concat(chunks).toString('utf8');
      requests.push({ method: req.method ?? '', path: u.pathname, query: Object.fromEntries(u.searchParams), headers: req.headers, body });
      handle(req, res, u, body);
    });
  });
  const origin = await new Promise<string>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`));
  });
  const issuer = origin;
  const mcpUrl = `${origin}${mcpPath}`;
  const redirectTargetPath = '/redirect-target';

  const metadata = (): Record<string, unknown> => {
    const m: Record<string, unknown> = {
      issuer,
      authorization_endpoint: `${origin}/authorize`,
      token_endpoint: `${origin}/token`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
    };
    if (sw.registration !== false) m.registration_endpoint = `${origin}/register`;
    if (sw.revocation !== false) m.revocation_endpoint = `${origin}/revoke`;
    for (const [k, v] of Object.entries(sw.metadataOverride ?? {})) {
      if (v === undefined) delete m[k];
      else m[k] = v;
    }
    return m;
  };

  /** The bent answers every endpoint shares; true when the mode answered. */
  const bent = (res: http.ServerResponse, mode: OAuthFixtureMode): boolean => {
    switch (mode) {
      case 'redirect':
        res.writeHead(302, { location: `${origin}${redirectTargetPath}` });
        res.end();
        return true;
      case 'stall':
        return true; // never answers; close() ends the socket
      case 'stall-body':
        res.writeHead(200, { 'content-type': 'application/json' });
        res.write('{"padding":"');
        return true;
      case 'oversize': {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.write('{"padding":"');
        const block = 'x'.repeat(16 * 1024);
        for (let n = 0; n < CAP_PAST; n += block.length) res.write(block);
        res.end('"}');
        return true;
      }
      case 'not-json':
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<html>not json</html>');
        return true;
      default:
        return false;
    }
  };

  const tokenAnswer = (clientId: string, resource: string | null): Record<string, unknown> => {
    const access = mint('access');
    const refresh = mint('refresh');
    liveAccess.add(access);
    liveRefresh.set(refresh, { clientId, resource });
    const a: Record<string, unknown> = { access_token: access, token_type: 'Bearer', refresh_token: refresh };
    if (sw.tokenLifetimeS !== null && sw.tokenLifetimeS !== undefined) a.expires_in = sw.tokenLifetimeS;
    return a;
  };

  function handle(req: http.IncomingMessage, res: http.ServerResponse, u: URL, body: string): void {
    const path = u.pathname;
    const modeOf = (e: OAuthFixtureEndpoint): OAuthFixtureMode => sw.modes?.[e] ?? 'ok';

    if (path === redirectTargetPath) {
      json(res, 200, { reached: true });
      return;
    }

    if (path.startsWith('/.well-known/oauth-protected-resource')) {
      const where = path === '/.well-known/oauth-protected-resource' ? 'root' : path === `/.well-known/oauth-protected-resource${mcpPath}` ? 'path' : null;
      if (where === null || sw.resourceMetadata !== where) {
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('not found');
        return;
      }
      const mode = modeOf('resource-metadata');
      if (bent(res, mode)) return;
      if (mode === 'malformed') return json(res, 200, { resource: mcpUrl });
      return json(res, 200, { resource: mcpUrl, authorization_servers: sw.authorizationServers ?? [issuer] });
    }

    if (path === '/.well-known/oauth-authorization-server') {
      const mode = modeOf('metadata');
      if (bent(res, mode)) return;
      if (mode === 'malformed') return json(res, 200, { issuer });
      return json(res, 200, metadata());
    }

    if (path === '/register' && req.method === 'POST') {
      const mode = modeOf('register');
      if (bent(res, mode)) return;
      if (mode === 'refuse') return json(res, 400, { error: 'invalid_client_metadata' });
      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        return json(res, 400, { error: 'invalid_client_metadata' });
      }
      const uris = (parsed as { redirect_uris?: unknown }).redirect_uris;
      if (!Array.isArray(uris) || uris.length === 0 || !uris.every((x) => typeof x === 'string')) {
        return json(res, 400, { error: 'invalid_redirect_uri' });
      }
      if (mode === 'malformed') return json(res, 201, { redirect_uris: uris });
      const clientId = mint('client', false);
      clients.set(clientId, { redirectUris: uris as string[] });
      const a: Record<string, unknown> = { client_id: clientId, redirect_uris: uris, token_endpoint_auth_method: 'none' };
      if (sw.clientSecret === true) a.client_secret = mint('client-secret');
      return json(res, 201, a);
    }

    if (path === '/authorize' && req.method === 'GET') {
      const mode = modeOf('authorize');
      if (bent(res, mode)) return;
      const q = u.searchParams;
      const client = clients.get(q.get('client_id') ?? '');
      const redirectUri = q.get('redirect_uri') ?? '';
      if (client === undefined || !client.redirectUris.includes(redirectUri) || q.get('response_type') !== 'code'
        || q.get('code_challenge_method') !== 'S256' || (q.get('code_challenge') ?? '') === '') {
        res.writeHead(400, { 'content-type': 'text/plain' });
        res.end('bad authorization request');
        return;
      }
      const back = new URL(redirectUri);
      const state = q.get('state');
      if (mode === 'deny') {
        back.searchParams.set('error', 'access_denied');
      } else {
        const code = mint('code');
        codes.set(code, { clientId: q.get('client_id')!, redirectUri, challenge: q.get('code_challenge')!, resource: q.get('resource'), used: false });
        back.searchParams.set('code', code);
      }
      if (state !== null) back.searchParams.set('state', state);
      res.writeHead(302, { location: back.toString() });
      res.end();
      return;
    }

    if (path === '/token' && req.method === 'POST') {
      const mode = modeOf('token');
      if (bent(res, mode)) return;
      if (mode === 'refuse') return json(res, 400, { error: 'invalid_client' });
      if (mode === 'invalid-grant') return json(res, 400, { error: 'invalid_grant' });
      if (mode === 'refuse-401') return json(res, 401, { error: 'invalid_client' });
      if (mode === 'refuse-other') return json(res, 400, { error: 'invalid_scope' });
      if (mode === 'rate-limited') return json(res, 429, { error: 'too_many_requests' });
      if (mode === 'rate-limited-invalid-grant') return json(res, 429, { error: 'invalid_grant' });
      if (mode === 'timeout-408') return json(res, 408, { error: 'temporarily_unavailable' });
      if (!(req.headers['content-type'] ?? '').startsWith('application/x-www-form-urlencoded')) {
        return json(res, 400, { error: 'invalid_request' });
      }
      const f = new URLSearchParams(body);
      const clientId = f.get('client_id') ?? '';
      const resource = f.get('resource');
      if (f.get('grant_type') === 'authorization_code') {
        const verifier = f.get('code_verifier') ?? '';
        if (verifier !== '') presented.push(verifier);
        const grant = codes.get(f.get('code') ?? '');
        if (grant === undefined || grant.used || grant.clientId !== clientId || grant.redirectUri !== f.get('redirect_uri')
          || s256(verifier) !== grant.challenge || (grant.resource !== null && grant.resource !== resource)) {
          if (grant !== undefined) grant.used = true;
          return json(res, 400, { error: 'invalid_grant' });
        }
        grant.used = true;
        if (mode === 'malformed') return json(res, 200, { token_type: 'Bearer' });
        return json(res, 200, tokenAnswer(clientId, resource));
      }
      if (f.get('grant_type') === 'refresh_token') {
        const old = f.get('refresh_token') ?? '';
        const held = liveRefresh.get(old);
        if (held === undefined || held.clientId !== clientId) return json(res, 400, { error: 'invalid_grant' });
        liveRefresh.delete(old); // rotation: the old refresh token is good once
        if (mode === 'malformed') return json(res, 200, { token_type: 'Bearer' });
        return json(res, 200, tokenAnswer(clientId, resource ?? held.resource));
      }
      return json(res, 400, { error: 'unsupported_grant_type' });
    }

    if (path === '/revoke' && req.method === 'POST') {
      const mode = modeOf('revoke');
      if (bent(res, mode)) return;
      if (mode === 'refuse') return json(res, 400, { error: 'invalid_client' });
      const token = new URLSearchParams(body).get('token') ?? '';
      liveAccess.delete(token);
      liveRefresh.delete(token);
      res.writeHead(200);
      res.end();
      return;
    }

    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  }

  return {
    url: origin,
    issuer,
    mcpUrl,
    redirectTargetPath,
    requests,
    set(next) {
      sw = { ...sw, ...next, modes: { ...sw.modes, ...next.modes } };
    },
    secrets: () => [...secrets, ...presented],
    accessLive: (token) => liveAccess.has(token),
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
}
