// L1 policy, context C12 (Kit): the console sign-in's pure decisions (Kit W5, Task 2; plan 2026-12-02-kit-w5-oauth). The server
// is an OAuth 2.1 client of a remote MCP service (Atlassian first): it reads the service's protected resource metadata when it
// has any (RFC 9728) and its authorisation server metadata (RFC 8414), registers itself as a public client (RFC 7591), sends the operator to the authorization endpoint with a PKCE S256
// challenge (RFC 7636) and the MCP URL as its resource indicator (RFC 8707), takes the callback back (or, in paste mode, the
// address the browser landed on), reads the token answer, and decides when to refresh it. Task 6 adds the catalog pass
// (`catalogOf`): what a service's tool list becomes as the gateway offers it.
//
// Pure: no fetch, no `fs`, no fastify, no clock and no randomness of its own. The random octets, the sha256 and `now` are
// injected, so `node:crypto` stays with the caller (the doors, L4). Every function decides; none mutates what it is handed (a
// used flow is marked by its caller). No secret (a verifier, a code, a token) appears in any word or detail returned here: the
// metadata refusal's details name a field, never a remote value.
import { passthroughToolName, type GatewayService, type PassthroughGatewayTool, type PassthroughRow } from '../../../shared/gateway.js';
import type { KitOauthRefusal } from '../../../shared/refusal.js';
import { capUtf8, redactShapedCount } from '../coord/redact.js';

// ─── Metadata (RFC 8414) ─────────────────────────────────────────────────────────────────────────────────────────

/** The authorisation server's endpoints, as the sign-in uses them. `registration` is null when the metadata offers no
 *  registration endpoint (the registration step then refuses `oauth-registration-unoffered`); `revocation` is null when it
 *  offers no revocation endpoint (sign-out then only forgets the tokens). */
export interface OAuthMeta {
  issuer: string;
  authorization: string;
  token: string;
  registration: string | null;
  revocation: string | null;
}

/** What the metadata verdict reads of a service's row: its issuer. A `PassthroughRow` is one; so is a fixture's `{ issuer }`, whose
 *  issuer is not the row's literal. */
export type MetadataRow = Readonly<Pick<PassthroughRow, 'issuer'>> | { readonly issuer: string };

export type MetadataVerdict = { ok: true; meta: OAuthMeta } | { ok: false; word: 'oauth-metadata-refused'; detail: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const originOf = (s: string): string | null => {
  try {
    return new URL(s).origin;
  } catch {
    return null;
  }
};

/** An endpoint field: a string that parses as a URL, carries no fragment (RFC 8414 §2), no user and no password (`fetch` refuses
 *  a URL with credentials, so this is a metadata refusal rather than a later thrown error) and sits on the issuer's origin
 *  exactly (scheme, host and port). The endpoint, or the reason in words that name the field. */
function endpointOf(raw: Record<string, unknown>, field: string, issuerOrigin: string): { url: string } | { detail: string } {
  const v = raw[field];
  if (typeof v !== 'string') return { detail: `${field} is not a string` };
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return { detail: `${field} is not a URL` };
  }
  if (u.hash !== '') return { detail: `${field} carries a fragment` };
  if (u.username !== '' || u.password !== '') return { detail: `${field} carries a user or a password` };
  if (u.origin !== issuerOrigin) return { detail: `${field} is not on the issuer's origin` };
  return { url: v };
}

/** An optional endpoint: absent (the key missing, or undefined) is null; present, it must pass as a required one does. */
function optionalEndpointOf(raw: Record<string, unknown>, field: string, issuerOrigin: string): { url: string | null } | { detail: string } {
  return raw[field] === undefined ? { url: null } : endpointOf(raw, field, issuerOrigin);
}

const offers = (raw: Record<string, unknown>, field: string, value: string): boolean => {
  const v = raw[field];
  return Array.isArray(v) && v.includes(value);
};

/** The metadata's verdict, against the row it was fetched for. Refused (`oauth-metadata-refused`, with a detail naming the
 *  field) unless: the answer is an object; its `issuer` is the row's, exactly; the authorization and token endpoints (and the
 *  registration and revocation endpoints, when offered) parse and sit on the issuer's origin; `code` is among the response
 *  types; and `S256` is among the PKCE methods (a server offering only `plain`, or naming none, is refused). The row is any
 *  `PassthroughRow`, or a fixture's `{ issuer }`: only the issuer is read. */
export function metadataVerdict(raw: unknown, row: MetadataRow): MetadataVerdict {
  const refuse = (detail: string): MetadataVerdict => ({ ok: false, word: 'oauth-metadata-refused', detail });
  if (!isRecord(raw)) return refuse('the metadata is not an object');
  if (raw.issuer !== row.issuer) return refuse("issuer is not the service's issuer");
  const issuerOrigin = originOf(row.issuer);
  if (issuerOrigin === null) return refuse("the service's issuer is not a URL");
  // An opaque origin serialises as the string 'null', which every opaque endpoint would also match.
  if (issuerOrigin === 'null') return refuse("the service's issuer has no origin");
  const authorization = endpointOf(raw, 'authorization_endpoint', issuerOrigin);
  if ('detail' in authorization) return refuse(authorization.detail);
  const token = endpointOf(raw, 'token_endpoint', issuerOrigin);
  if ('detail' in token) return refuse(token.detail);
  const registration = optionalEndpointOf(raw, 'registration_endpoint', issuerOrigin);
  if ('detail' in registration) return refuse(registration.detail);
  const revocation = optionalEndpointOf(raw, 'revocation_endpoint', issuerOrigin);
  if ('detail' in revocation) return refuse(revocation.detail);
  if (!offers(raw, 'response_types_supported', 'code')) return refuse('response_types_supported does not offer code');
  if (!offers(raw, 'code_challenge_methods_supported', 'S256')) return refuse('code_challenge_methods_supported does not offer S256');
  return {
    ok: true,
    meta: { issuer: row.issuer, authorization: authorization.url, token: token.url, registration: registration.url, revocation: revocation.url },
  };
}

// ─── Discovery (RFC 9728, then RFC 8414) ─────────────────────────────────────────────────────────────────────────

const RESOURCE_WELL_KNOWN = '/.well-known/oauth-protected-resource';
const AS_WELL_KNOWN = '/.well-known/oauth-authorization-server';

/** The URL's path for a well-known insertion (RFC 8615 as RFC 9728 §3.1 and RFC 8414 §3.1 use it): empty for the root, else the
 *  path itself; the query and the fragment are not carried. */
const insertedPath = (u: URL): string => (u.pathname === '/' ? '' : u.pathname);

/** Where a service's protected resource metadata is asked (RFC 9728 §3.1): the well-known name inserted before the MCP URL's
 *  path, then at the origin alone (once, when the MCP URL is the root). Null when the MCP URL does not parse. */
export function resourceMetadataUrls(mcpUrl: string): string[] | null {
  let u: URL;
  try {
    u = new URL(mcpUrl);
  } catch {
    return null;
  }
  const path = insertedPath(u);
  const root = `${u.origin}${RESOURCE_WELL_KNOWN}`;
  return path === '' ? [root] : [`${root}${path}`, root];
}

/** Where the authorisation server metadata is asked (RFC 8414 §3.1): the well-known name inserted between the issuer's origin
 *  and its path (an issuer with no path, as Atlassian's, is `<issuer>/.well-known/oauth-authorization-server`). Null when the
 *  issuer does not parse. */
export function authServerMetadataUrl(issuer: string): string | null {
  let u: URL;
  try {
    u = new URL(issuer);
  } catch {
    return null;
  }
  return `${u.origin}${AS_WELL_KNOWN}${insertedPath(u).replace(/\/$/, '')}`;
}

export type ResourceMetadataVerdict = { ok: true } | { ok: false; word: 'oauth-metadata-refused'; detail: string };

/** The protected resource metadata's verdict (RFC 9728 §2): its first authorisation server must be the row's issuer, exactly, so
 *  a resource that names another server never sends the sign-in there. The details name the field, never a remote value. */
export function resourceMetadataVerdict(raw: unknown, row: MetadataRow): ResourceMetadataVerdict {
  const refuse = (detail: string): ResourceMetadataVerdict => ({ ok: false, word: 'oauth-metadata-refused', detail });
  if (!isRecord(raw)) return refuse('the resource metadata is not an object');
  const servers = raw.authorization_servers;
  if (!Array.isArray(servers) || servers.length === 0) return refuse('authorization_servers is not a non-empty list');
  if (servers[0] !== row.issuer) return refuse("authorization_servers does not name the service's issuer first");
  return { ok: true };
}

// ─── Registration (RFC 7591) and the redirect URIs ───────────────────────────────────────────────────────────────

/** The callback mode's path, under the console's origin. */
const CALLBACK_PATH = '/api/kit/oauth/callback';

/** The callback mode's redirect URI: the console's origin (`CCRC_ORIGIN`) and the callback door's path. */
export const callbackRedirectUri = (origin: string): string => `${origin.replace(/\/+$/, '')}${CALLBACK_PATH}`;

/** The paste mode's redirect URI: a loopback address nothing listens on, so the browser lands on a page that does not load and
 *  the operator pastes that address into the console. */
export const PASTE_REDIRECT_URI = 'http://127.0.0.1:53682/callback';

export interface RegistrationBody {
  client_name: 'Overlord';
  redirect_uris: [string];
  grant_types: ['authorization_code', 'refresh_token'];
  response_types: ['code'];
  token_endpoint_auth_method: 'none';
}

/** The dynamic registration's body: a public client (no secret) for one redirect URI. */
export const registrationBody = (redirectUri: string): RegistrationBody => ({
  client_name: 'Overlord',
  redirect_uris: [redirectUri],
  grant_types: ['authorization_code', 'refresh_token'],
  response_types: ['code'],
  token_endpoint_auth_method: 'none',
});

/** The registration answer, read (RFC 7591 §3.2.1): a non-empty string `client_id`, and a `client_secret` when the server issued
 *  one (a public client usually gets none; an issued one must be a non-empty string). Null for anything else. */
export function registrationAnswerOf(raw: unknown): { clientId: string; clientSecret: string | null } | null {
  if (!isRecord(raw)) return null;
  const { client_id: clientId, client_secret: secret } = raw;
  if (typeof clientId !== 'string' || clientId === '') return null;
  if (secret !== undefined && (typeof secret !== 'string' || secret === '')) return null;
  return { clientId, clientSecret: secret === undefined ? null : secret };
}

// ─── PKCE (RFC 7636) and the authorization request ───────────────────────────────────────────────────────────────

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Base64url without padding (RFC 4648 §5), over the octets alone: no `Buffer`, so the decider is plain JavaScript. */
function base64url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const left = bytes.length - i;
    out += B64URL[(n >> 18) & 63]! + B64URL[(n >> 12) & 63]!;
    if (left > 1) out += B64URL[(n >> 6) & 63]!;
    if (left > 2) out += B64URL[n & 63]!;
  }
  return out;
}

/** The random octets the verifier is made from: 32 octets are 43 base64url characters, inside RFC 7636's 43 to 128. */
const PKCE_OCTETS = 32;

/** The PKCE pair: the verifier is the random octets in base64url, the challenge the base64url of the verifier's sha256 (S256).
 *  Any count but 32 octets is a caller's error, thrown, never answered. */
export function pkcePair(random32: Uint8Array, sha256: (s: string) => Uint8Array): { verifier: string; challenge: string } {
  if (random32.length !== PKCE_OCTETS) throw new RangeError(`pkcePair needs exactly ${PKCE_OCTETS} random octets`);
  const verifier = base64url(random32);
  return { verifier, challenge: base64url(sha256(verifier)) };
}

/** The authorization request: the endpoint's own query kept, then the code flow's parameters set (each once, overriding the
 *  endpoint's own of that name), with the S256 challenge and the resource indicator (RFC 8707: the MCP URL the token is for). */
export function authorizeUrl(meta: OAuthMeta, clientId: string, redirectUri: string, challenge: string, state: string, resource: string): string {
  const u = new URL(meta.authorization);
  const set: ReadonlyArray<[string, string]> = [
    ['response_type', 'code'], ['client_id', clientId], ['redirect_uri', redirectUri], ['code_challenge', challenge],
    ['code_challenge_method', 'S256'], ['state', state], ['resource', resource],
  ];
  for (const [k, v] of set) u.searchParams.set(k, v);
  return u.toString();
}

// ─── The callback ────────────────────────────────────────────────────────────────────────────────────────────────

/** A sign-in begun and not yet finished, kept in the server's memory by its state. */
export interface PendingFlow {
  service: GatewayService;
  state: string;
  verifier: string;
  consoleSession: string;
  mode: 'callback' | 'paste';
  redirectUri: string;
  /** When it was begun, in ms. */
  at: number;
  used: boolean;
}

/** A pending flow's life: a callback more than 10 minutes after the flow began is refused `oauth-state-expired`. */
export const FLOW_LIFE_MS = 10 * 60_000;

/** The callback's query, as the callback door or the pasted address carries it. */
export interface CallbackQuery {
  state?: string;
  code?: string;
  error?: string;
}

export type CallbackWord = Extract<KitOauthRefusal,
  'oauth-state-unknown' | 'oauth-state-used' | 'oauth-state-foreign' | 'oauth-state-expired' | 'oauth-denied' | 'oauth-exchange-refused'>;

export type CallbackVerdict = { ok: true; flow: PendingFlow; code: string } | { ok: false; word: CallbackWord };

/** The door a callback arrives at: the callback door (`mode: 'callback'`) or a service's paste door (`mode: 'paste'`), and the
 *  service it finishes. A flow finishes only at its own door. */
export interface CallbackDoor {
  mode: PendingFlow['mode'];
  service: string;
}

/** The callback's verdict over the pending flows (keyed by state), at one door, for the session presenting it. In order: the
 *  state unknown, or a flow of another mode or service than the door's (also `oauth-state-unknown`, before the session check, so
 *  a mismatch reveals nothing); the flow already used; another session's; past its life (a non-finite age fails closed, as
 *  expired); then, the flow being this session's, a provider error (`access_denied` is `oauth-denied`, any other
 *  `oauth-exchange-refused`); last, no code. On a pass the flow and the code go back to the caller, which marks the flow used
 *  before it exchanges: this function decides and mutates nothing. */
export function callbackVerdict(flows: ReadonlyMap<string, PendingFlow>, door: CallbackDoor, q: CallbackQuery, consoleSession: string, now: number): CallbackVerdict {
  const refuse = (word: CallbackWord): CallbackVerdict => ({ ok: false, word });
  const flow = q.state === undefined || q.state === '' ? undefined : flows.get(q.state);
  if (flow === undefined) return refuse('oauth-state-unknown');
  if (flow.mode !== door.mode || flow.service !== door.service) return refuse('oauth-state-unknown');
  if (flow.used) return refuse('oauth-state-used');
  if (flow.consoleSession !== consoleSession) return refuse('oauth-state-foreign');
  if (!(now - flow.at <= FLOW_LIFE_MS)) return refuse('oauth-state-expired');
  if (q.error !== undefined && q.error !== '') return refuse(q.error === 'access_denied' ? 'oauth-denied' : 'oauth-exchange-refused');
  if (q.code === undefined || q.code === '') return refuse('oauth-exchange-refused');
  return { ok: true, flow, code: q.code };
}

/** The longest pasted address read: past it the text is no callback address. */
const PASTE_MAX_CHARS = 8192;

/** The paste redirect URI, parsed once. */
const PASTE_REDIRECT = new URL(PASTE_REDIRECT_URI);

/** The paste mode's reader: the pasted text, trimmed, must be an address whose scheme, host, port and path equal
 *  `PASTE_REDIRECT_URI` (the paste flow's own redirect; the console's callback address is refused), that carries no user or
 *  password, with a query. Its `state` and `code`, or a provider `error` (with the state when the address carries one); null for
 *  anything else. Either answer is a `CallbackQuery`, so it feeds `callbackVerdict` at the paste door. */
export function pastedCallback(text: string): { state: string; code: string } | { error: string; state?: string } | null {
  const t = text.trim();
  if (t.length === 0 || t.length > PASTE_MAX_CHARS) return null;
  let u: URL;
  try {
    u = new URL(t);
  } catch {
    return null;
  }
  const r = PASTE_REDIRECT;
  if (u.origin !== r.origin || u.pathname !== r.pathname || u.username !== '' || u.password !== '') return null;
  const state = u.searchParams.get('state');
  const error = u.searchParams.get('error');
  if (error !== null && error !== '') return state !== null && state !== '' ? { error, state } : { error };
  const code = u.searchParams.get('code');
  if (state === null || state === '' || code === null || code === '') return null;
  return { state, code };
}

// ─── Tokens ──────────────────────────────────────────────────────────────────────────────────────────────────────

export interface TokenAnswer {
  access: string;
  refresh: string | null;
  /** When the access token expires, in ms; null when the answer gave no lifetime. */
  expiresAt: number | null;
}

/** The token endpoint's answer, read: a non-empty `access_token`, a `token_type` of Bearer (any case), an optional non-empty
 *  `refresh_token`, and an optional positive finite `expires_in` in seconds whose expiry time is finite. Null for anything else, a
 *  malformed optional field included. */
export function tokenAnswerOf(raw: unknown, now: number): TokenAnswer | null {
  if (!isRecord(raw)) return null;
  const { access_token: access, token_type: type, refresh_token: refresh, expires_in: expiresIn } = raw;
  if (typeof access !== 'string' || access === '') return null;
  if (typeof type !== 'string' || type.toLowerCase() !== 'bearer') return null;
  if (refresh !== undefined && (typeof refresh !== 'string' || refresh === '')) return null;
  if (expiresIn !== undefined && (typeof expiresIn !== 'number' || !Number.isFinite(expiresIn) || expiresIn <= 0)) return null;
  const expiresAt = expiresIn === undefined ? null : now + expiresIn * 1000;
  // A finite but huge lifetime overflows to Infinity: never due, and stored as JSON null. Refused like any malformed field.
  if (expiresAt !== null && !Number.isFinite(expiresAt)) return null;
  return { access, refresh: refresh === undefined ? null : refresh, expiresAt };
}

/** The token endpoint's own error codes (RFC 6749 §5.2) that refuse the request itself, neither the grant nor the client
 *  (review 4756 F2): a refresh refused with one of them expires the sign-in and keeps the client. */
const REQUEST_REFUSED_ERRORS: readonly string[] = ['invalid_request', 'invalid_scope', 'unsupported_grant_type'];

/** A token endpoint's error answer, read (RFC 6749 §5.2): `invalid_grant` (the code or the refresh token is no longer good) is
 *  its own word; `invalid_client` and `unauthorized_client` (the service no longer takes the registered client) are
 *  `client-refused`; `invalid_request`, `invalid_scope` and `unsupported_grant_type` are `request-refused`; any other error
 *  string (one §5.2 does not define, such as a rate limit's) is `other`; null when the answer carries no non-empty string
 *  `error`. */
export function tokenErrorOf(raw: unknown): 'invalid-grant' | 'client-refused' | 'request-refused' | 'other' | null {
  if (!isRecord(raw) || typeof raw.error !== 'string' || raw.error === '') return null;
  if (raw.error === 'invalid_grant') return 'invalid-grant';
  if (raw.error === 'invalid_client' || raw.error === 'unauthorized_client') return 'client-refused';
  return REQUEST_REFUSED_ERRORS.includes(raw.error) ? 'request-refused' : 'other';
}

/** A remote answer as the HTTP adapter read it: its status and its JSON body, or why the body could not be read (not JSON, or
 *  past the answer cap). */
export type ReadAnswer = { status: number; json: unknown } | { status: number; unreadable: 'not-json' | 'over-cap' };

/** A refresh's answer, as the sign-in store's refresher answers it (`oauthStore.ts#RefreshAnswer`): new tokens, or one of four
 *  words. */
export type RefreshVerdict = TokenAnswer | 'invalid-grant' | 'client-refused' | 'refresh-refused' | 'unreachable';

/** The 4xx statuses that say "not now" rather than "no": a request timeout and a rate limit. A refresh answered with one never
 *  expires the sign-in, whatever client or request error its body names (review 4756 F2: a brief rate limit never costs a
 *  sign-in). */
const TRANSIENT_4XX: readonly number[] = [408, 429];

/** The token endpoint's answer to a refresh (the coordinator's rulings on review 4749 F4 and m2, and review 4756 F2: a refresh
 *  the service refuses expires the sign-in; anything that is not such a refusal stays unreachable). A 200 carrying a token
 *  answer is the new tokens. An error answer whose OAuth error is `invalid_grant`, at any status but a 200, a 408 and a 429, is `invalid-grant`
 *  (the store moves the sign-in to `expired` and removes its token slots). On a 4xx other than 408 and 429: `invalid_client` or
 *  `unauthorized_client` is `client-refused` (the store does the same and also forgets the registered client, so the next
 *  sign-in registers again), and the other §5.2 codes, `invalid_request`, `invalid_scope` and `unsupported_grant_type`, are
 *  `refresh-refused` (the store expires the sign-in as for `invalid-grant` and keeps the client). Everything else is
 *  `unreachable`, which keeps the held token while it lives and expires nothing: no answer, a 5xx with no `invalid_grant`, a
 *  408 or a 429, an error string §5.2 does not define, a 4xx that carries no OAuth error, an unreadable body, a 200 that is no
 *  token answer, an error answer on another status. */
export function refreshVerdict(answer: ReadAnswer, now: number): RefreshVerdict {
  if (!('json' in answer)) return 'unreachable';
  const { status, json } = answer;
  if (status === 200) return tokenAnswerOf(json, now) ?? 'unreachable';
  // A 408 or a 429 is read first: a brief rate limit or timeout never costs a sign-in, `invalid_grant` in its body included.
  if (TRANSIENT_4XX.includes(status)) return 'unreachable';
  const error = tokenErrorOf(json);
  if (error === 'invalid-grant') return 'invalid-grant';
  if (status < 400 || status > 499) return 'unreachable';
  if (error === 'client-refused') return 'client-refused';
  return error === 'request-refused' ? 'refresh-refused' : 'unreachable';
}

/** How long before expiry a token is refreshed. */
export const REFRESH_MARGIN_MS = 60_000;

/** True when the access token has under a minute left (or has expired); a token with no expiry is never due. Named
 *  `tokenRefreshDue`, not the plan's `refreshDue`: the docs reader's `server/src/docs/policy.ts#refreshDue` holds that name, and
 *  the single-definition guard keeps every docs export's name to one declaration. */
export const tokenRefreshDue = (expiresAt: number | null, now: number): boolean => expiresAt !== null && expiresAt - now < REFRESH_MARGIN_MS;

/** After a live catalog fetch of the tools door fails, how long no new one is started for that service (final review, T7-4). */
export const CATALOG_RETRY_AFTER_MS = 60_000;

/** True while a service's live catalog fetch is held back: its last one failed at `failedAt` (null: none failed since a success
 *  or the server's start) and `CATALOG_RETRY_AFTER_MS` has not passed since. */
export const catalogFetchHeld = (failedAt: number | null, now: number): boolean => failedAt !== null && now - failedAt < CATALOG_RETRY_AFTER_MS;

// ─── The catalog pass (Task 6) ───────────────────────────────────────────────────────────────────────────────────

/** A remote tool as the catalog pass reads it: the shape `mcpRemote.ts#RemoteMcpTool` lists, declared here so this decider
 *  imports nothing from an adapter. */
export interface RemoteToolFacts {
  name: string;
  description: string;
  inputSchema: object;
  annotations: Record<string, unknown> | null;
}

/** The longest description the gateway offers for a remote tool, in UTF-8 bytes. A description is the service's text and reaches
 *  the model; nothing reads its meaning, so it is masked and cut, never judged. */
export const CATALOG_DESCRIPTION_MAX_BYTES = 2048;

/**
 * The catalog pass: what a service listed, as the gateway offers it. Each tool is named `<service>_<remote name>` through
 * `passthroughToolName`; a tool whose name cannot be made (outside the grammar, or past Claude Code's full-name limit), and a
 * second tool under a name already taken, is dropped and counted. A tool writes unless the remote marks it `readOnlyHint: true`
 * exactly: unmarked, or marked anything else, is a write, never assumed read-only. The description is masked by the egress
 * profile (`redactShapedCount`, the one masker of shaped text) and then cut at `CATALOG_DESCRIPTION_MAX_BYTES`, never inside a
 * character. Pure: the masker and the cut take no I/O, and what it is handed is not changed.
 */
export function catalogOf(service: PassthroughGatewayTool['service'], remote: readonly RemoteToolFacts[]):
  { tools: PassthroughGatewayTool[]; dropped: number } {
  const tools: PassthroughGatewayTool[] = [];
  const taken = new Set<string>();
  let dropped = 0;
  for (const t of remote) {
    const name = passthroughToolName(service, t.name);
    if (name === null || taken.has(name)) {
      dropped++;
      continue;
    }
    taken.add(name);
    tools.push({
      service, name, remoteName: t.name, write: t.annotations?.['readOnlyHint'] !== true,
      description: capUtf8(redactShapedCount('egress', t.description).text, CATALOG_DESCRIPTION_MAX_BYTES),
      inputSchema: t.inputSchema,
    });
  }
  return { tools, dropped };
}
