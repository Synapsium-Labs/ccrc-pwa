// L3 adapter, context C12 (Kit): the console sign-in's HTTP calls to a remote MCP service's authorisation server (Kit W5, Task 4;
// plan 2026-12-02-kit-w5-oauth). The server is an OAuth 2.1 public client: it discovers the server (RFC 9728 protected resource
// metadata at the MCP URL, then RFC 8414 metadata at the issuer), registers itself (RFC 7591), exchanges a code with its PKCE
// verifier (RFC 7636) for tokens, refreshes them, and revokes a token on sign-out (RFC 7009, best effort).
//
// It decides nothing of its own: every answer it reads goes to `oauthPolicy.ts`' deciders (the metadata, the resource
// metadata, the registration answer, the token answer, the refresh answer), and what comes back is theirs. What this file owns
// is the transport, and each call keeps it:
// - ITS OWN DEADLINE (default 10 s), over the request and the whole body, so the sign-in store's chain never waits on a hung
//   call. The timer is a local of the call and is cleared when the call ends.
// - NO REDIRECT FOLLOWED (`redirect: 'manual'`): a 3xx is a refusal, and its target is never requested, so a code, a verifier
//   or a token never reaches another origin.
// - A 256 KiB ANSWER CAP, read as a stream: past it the read stops and the body is cancelled.
// - JSON ONLY: an answer is read when its media type is `application/json` (or a `+json` type) and it parses.
// - A GENERIC CLIENT: `user-agent: ccrc-kit-oauth`, naming no host and no person.
// - NEVER A VALUE IN A FAILURE: a failure is a word and a detail that names the step and the HTTP status. No request value (a
//   code, a verifier, a token, a client id) and no response value goes into a detail, a log line or a throw; an error the
//   transport throws is caught and never carried. Nothing here writes a console line.
import {
  authServerMetadataUrl, metadataVerdict, refreshVerdict, registrationAnswerOf, resourceMetadataUrls, resourceMetadataVerdict,
  tokenAnswerOf, tokenErrorOf, type OAuthMeta, type ReadAnswer, type RefreshVerdict, type RegistrationBody, type TokenAnswer,
} from './oauthPolicy.js';
import type { KitOauthRefusal } from '../../../shared/refusal.js';

/** The answer cap: past it an answer is not read. */
export const OAUTH_ANSWER_CAP_BYTES = 256 * 1024;
/** The client every request names. */
export const OAUTH_USER_AGENT = 'ccrc-kit-oauth';
/** A call's default deadline. */
export const OAUTH_DEADLINE_MS = 10_000;

/** What discovery reads of a service's row: its MCP URL and its issuer (a `PassthroughRow` is one; so is a fixture's). */
export interface OAuthHttpRow { readonly mcpUrl: string; readonly issuer: string }

export type OAuthHttpFailure<W extends KitOauthRefusal> = { ok: false; word: W; detail: string };
export type DiscoverAnswer = { ok: true; meta: OAuthMeta } | OAuthHttpFailure<'oauth-metadata-refused'>;
export type RegisterAnswer =
  | { ok: true; clientId: string; clientSecret: string | null }
  | OAuthHttpFailure<'oauth-registration-unoffered' | 'oauth-registration-refused'>;
export type ExchangeAnswer = { ok: true; tokens: TokenAnswer } | OAuthHttpFailure<'oauth-exchange-refused'>;
/** `revoked` on a 2xx; `unoffered` when the metadata names no revocation endpoint (no request is made); `failed` otherwise. */
export type RevokeAnswer = 'revoked' | 'unoffered' | 'failed';

export interface OAuthHttp {
  discover(row: OAuthHttpRow): Promise<DiscoverAnswer>;
  register(meta: OAuthMeta, body: RegistrationBody): Promise<RegisterAnswer>;
  /** `now` is the caller's clock (the composition's injected one), from which the tokens' `expiresAt` is measured: the adapter
   *  reads no clock of its own, so the expiry is measured on the clock that later judges it (final review M7). */
  exchange(meta: OAuthMeta, clientId: string, code: string, verifier: string, redirectUri: string, resource: string, now: number): Promise<ExchangeAnswer>;
  /** The refresh, answered as the sign-in store's refresher takes it, plus `refresh-refused` (see `refreshVerdict`). `now` as for
   *  `exchange`. */
  refresh(meta: OAuthMeta, clientId: string, refreshToken: string, resource: string, now: number): Promise<RefreshVerdict>;
  revoke(meta: OAuthMeta, clientId: string, token: string): Promise<RevokeAnswer>;
}

/** One call's outcome at the transport: an answer read (or unreadable, with its status), a redirect not followed, the deadline
 *  passed, or the request failing (a refused connection, a reset, a thrown error). */
type Fetched = { kind: 'answer'; answer: ReadAnswer } | { kind: 'redirect'; status: number } | { kind: 'deadline' } | { kind: 'network' };

type Request = { method: 'GET' } | { method: 'POST'; contentType: 'application/json' | 'application/x-www-form-urlencoded'; body: string };

const isJsonType = (contentType: string | null): boolean => {
  const media = (contentType ?? '').split(';')[0]!.trim().toLowerCase();
  return media === 'application/json' || (media.startsWith('application/') && media.endsWith('+json'));
};

/** The body, read as a stream up to the cap: its octets, or `over-cap` once a length header or the running count passes it. */
async function readCapped(res: Response): Promise<Uint8Array | 'over-cap'> {
  const declared = Number(res.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > OAUTH_ANSWER_CAP_BYTES) {
    res.body?.cancel().catch(() => undefined);
    return 'over-cap';
  }
  if (res.body === null) return new Uint8Array(0);
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > OAUTH_ANSWER_CAP_BYTES) {
      reader.cancel().catch(() => undefined);
      return 'over-cap';
    }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

/** What a step's failure says: the step, then the status and why. Never a value. */
function failureDetail(step: string, f: Exclude<Fetched, { kind: 'answer' }> | { kind: 'status'; status: number } | { kind: 'unreadable'; status: number; why: 'not-json' | 'over-cap' }): string {
  switch (f.kind) {
    case 'deadline': return `${step}: no answer within the deadline`;
    case 'network': return `${step}: the request failed`;
    case 'redirect': return `${step}: HTTP ${f.status}, a redirect, not followed`;
    case 'status': return `${step}: HTTP ${f.status}`;
    case 'unreadable': return `${step}: HTTP ${f.status}, ${f.why === 'over-cap' ? `the answer is over ${OAUTH_ANSWER_CAP_BYTES / 1024} KiB` : 'the answer is not JSON'}`;
  }
}

/** A step's JSON body when the call answered one of `statuses` with readable JSON, else the failure's detail. */
function jsonOf(step: string, f: Fetched, statuses: readonly number[]): { json: unknown; status: number } | { detail: string } {
  if (f.kind !== 'answer') return { detail: failureDetail(step, f) };
  const a = f.answer;
  if (!statuses.includes(a.status)) return { detail: failureDetail(step, { kind: 'status', status: a.status }) };
  if (!('json' in a)) return { detail: failureDetail(step, { kind: 'unreadable', status: a.status, why: a.unreadable }) };
  return { json: a.json, status: a.status };
}

/** The adapter over an injected `fetch` (tests pass the real global one against the loopback fixture). */
export function oauthHttp(fetchImpl: typeof fetch, deadlineMs: number = OAUTH_DEADLINE_MS): OAuthHttp {
  /** One call: its own deadline over the request and the body, no redirect followed, the body capped and read as JSON. */
  async function call(url: string, req: Request): Promise<Fetched> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), deadlineMs);
    try {
      const headers: Record<string, string> = { 'user-agent': OAUTH_USER_AGENT, accept: 'application/json' };
      if (req.method === 'POST') headers['content-type'] = req.contentType;
      const res = await fetchImpl(url, {
        method: req.method, headers, redirect: 'manual', signal: controller.signal, ...(req.method === 'POST' ? { body: req.body } : {}),
      });
      if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) {
        res.body?.cancel().catch(() => undefined);
        return { kind: 'redirect', status: res.status };
      }
      const bytes = await readCapped(res);
      if (bytes === 'over-cap') return { kind: 'answer', answer: { status: res.status, unreadable: 'over-cap' } };
      if (!isJsonType(res.headers.get('content-type'))) return { kind: 'answer', answer: { status: res.status, unreadable: 'not-json' } };
      let json: unknown;
      try {
        json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      } catch {
        return { kind: 'answer', answer: { status: res.status, unreadable: 'not-json' } };
      }
      return { kind: 'answer', answer: { status: res.status, json } };
    } catch {
      return controller.signal.aborted ? { kind: 'deadline' } : { kind: 'network' };
    } finally {
      clearTimeout(timer);
    }
  }

  const form = (fields: Record<string, string>): Request => ({
    method: 'POST', contentType: 'application/x-www-form-urlencoded', body: new URLSearchParams(fields).toString(),
  });

  return {
    async discover(row) {
      const refuse = (detail: string): DiscoverAnswer => ({ ok: false, word: 'oauth-metadata-refused', detail });
      const resourceUrls = resourceMetadataUrls(row.mcpUrl);
      if (resourceUrls === null) return refuse('the MCP URL is not a URL');
      for (const [i, url] of resourceUrls.entries()) {
        const step = i === 0 && resourceUrls.length > 1 ? 'resource metadata at the MCP path' : 'resource metadata at the origin';
        const f = await call(url, { method: 'GET' });
        // RFC 9728 is optional: a 404 is no resource metadata here (Atlassian has none), and the next address is asked.
        if (f.kind === 'answer' && f.answer.status === 404) continue;
        const j = jsonOf(step, f, [200]);
        if ('detail' in j) return refuse(j.detail);
        const v = resourceMetadataVerdict(j.json, row);
        if (!v.ok) return v;
        break;
      }
      const asUrl = authServerMetadataUrl(row.issuer);
      if (asUrl === null) return refuse("the service's issuer is not a URL");
      const j = jsonOf('authorization server metadata', await call(asUrl, { method: 'GET' }), [200]);
      if ('detail' in j) return refuse(j.detail);
      return metadataVerdict(j.json, row);
    },

    async register(meta, body) {
      if (meta.registration === null) {
        return { ok: false, word: 'oauth-registration-unoffered', detail: 'the metadata offers no registration endpoint' };
      }
      const refuse = (detail: string): RegisterAnswer => ({ ok: false, word: 'oauth-registration-refused', detail });
      const j = jsonOf('registration', await call(meta.registration, { method: 'POST', contentType: 'application/json', body: JSON.stringify(body) }), [200, 201]);
      if ('detail' in j) return refuse(j.detail);
      const reg = registrationAnswerOf(j.json);
      if (reg === null) return refuse(`registration: HTTP ${j.status}, the answer carries no client_id`);
      return { ok: true, clientId: reg.clientId, clientSecret: reg.clientSecret };
    },

    async exchange(meta, clientId, code, verifier, redirectUri, resource, now) {
      const refuse = (detail: string): ExchangeAnswer => ({ ok: false, word: 'oauth-exchange-refused', detail });
      const f = await call(meta.token, form({
        grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri, client_id: clientId, resource,
      }));
      if (f.kind === 'answer' && f.answer.status !== 200 && 'json' in f.answer && tokenErrorOf(f.answer.json) !== null) {
        return refuse(`token: HTTP ${f.answer.status}, an OAuth error answer`);
      }
      const j = jsonOf('token', f, [200]);
      if ('detail' in j) return refuse(j.detail);
      const tokens = tokenAnswerOf(j.json, now);
      if (tokens === null) return refuse('token: HTTP 200, the token answer is malformed');
      return { ok: true, tokens };
    },

    async refresh(meta, clientId, refreshToken, resource, now) {
      const f = await call(meta.token, form({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId, resource }));
      // A redirect, the deadline and a failed request are no answer: the store keeps the held token while it lives.
      if (f.kind !== 'answer') return 'unreachable';
      return refreshVerdict(f.answer, now);
    },

    async revoke(meta, clientId, token) {
      if (meta.revocation === null) return 'unoffered';
      const f = await call(meta.revocation, form({ token, client_id: clientId }));
      return f.kind === 'answer' && f.answer.status >= 200 && f.answer.status < 300 ? 'revoked' : 'failed';
    },
  };
}
