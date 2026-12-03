// L3 adapter, context C12 (Kit): the outbound MCP client the gateway's passthrough lane uses to reach a remote OAuth MCP service
// (Kit W5, Task 5; plan 2026-12-02-kit-w5-oauth). Streamable HTTP, JSON-RPC over POST: `initialize`, the `initialized`
// notification, `tools/list` across cursors, and `tools/call`. It decides nothing of the gateway's: the token is handed in per
// call (the sign-in store's), the row names only the MCP URL, and what comes back is a word and a detail for the caller (Task 7)
// to map, refresh-and-retry on `service-unauthorized`, and mask. What this file owns is the transport, and each call keeps it:
// - ONE DEADLINE per outward call (default 30 s), over everything it does, `initialize` included when it has to happen, and over
//   the reading of an event stream. One AbortSignal, a timer that is a local of the call and cleared when it ends.
// - NO REDIRECT FOLLOWED (`redirect: 'manual'`): a 3xx is `service-refused`, its status named and its Location never read, so a
//   bearer never reaches another origin.
// - A 1 MiB ANSWER CAP, read as a stream (a JSON body or an event stream alike); past it `service-answer-too-large`.
// - THE TOKEN ONLY IN `Authorization: Bearer`: never a URL, a body, a detail or a log line. A transport error is caught and never
//   carried; nothing here writes a console line.
// - THE SESSION: the `Mcp-Session-Id` a service issues is kept per MCP URL in this instance's own closure (one instance lives per
//   server), sent with the protocol version `2025-06-18` after initialize, and dropped on a 404, which re-initializes ONCE. The
//   caller drops it too (`forget`, final review M4): the sign-in composition does on a sign-out and whenever the token it holds
//   changes, so a session made under one sign-in is never sent with another's token.
// - THE CALLER'S SIGNAL: a call takes an optional signal of its caller's (the composition's one answer budget, final review I2),
//   which ends it as its own deadline does, whichever comes first.
import type { KitGatewayRefusal } from '../../../shared/refusal.js';
import { capUtf8, redactShapedCount } from '../coord/redact.js';

export const MCP_PROTOCOL_VERSION = '2025-06-18';
export const MCP_ANSWER_CAP_BYTES = 1024 * 1024;
export const MCP_USER_AGENT = 'ccrc-kit-mcp';
export const MCP_DEADLINE_MS = 30_000;
/** Most tools one service may list across its pages. */
export const MCP_MAX_TOOLS = 200;

/** `service-unauthorized` is this adapter's own word (a 401): the caller refreshes the token and asks once more, and never
 *  answers it to anyone. The other three are the gateway's. */
export type McpRemoteWord = 'service-unauthorized' | Extract<KitGatewayRefusal, 'service-unreachable' | 'service-refused' | 'service-answer-too-large'>;
export type McpRemoteFailure = { ok: false; word: McpRemoteWord; detail: string };

/** What discovery of a service's tools reads of its row: the MCP URL (a `PassthroughRow` is one; so is a fixture's). */
export interface McpRemoteRow { readonly mcpUrl: string }

/** One tool exactly as the remote listed it; the gateway's own tool type is Task 7's mapping. */
export interface RemoteMcpTool { name: string; description: string; inputSchema: object; annotations: Record<string, unknown> | null }
export interface RemoteMcpResult { content: unknown[]; isError: boolean; structuredContent?: unknown }

export interface McpRemote {
  /** Every tool the service lists across its pages, and `dropped`: how many listed entries were skipped (no name, or an input
   *  schema that is not an object), which the caller counts with the catalog pass's own. */
  listTools(row: McpRemoteRow, token: string, signal?: AbortSignal): Promise<{ ok: true; tools: RemoteMcpTool[]; dropped: number } | McpRemoteFailure>;
  callTool(row: McpRemoteRow, token: string, remoteName: string, args: Record<string, unknown>, signal?: AbortSignal):
    Promise<{ ok: true; result: RemoteMcpResult } | McpRemoteFailure>;
  /** Drops the session kept for the row's MCP URL, so the next call initializes anew; nothing when none is kept. */
  forget(row: McpRemoteRow): void;
}

type Message = Record<string, unknown>;
/** One POST's outcome: a JSON-RPC message read, an empty 2xx, a 404 (a lost session), a session id issued, or a failure. */
type Posted = { ok: true; message: Message | null; sessionId: string | null } | { ok: false; gone: true } | McpRemoteFailure;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fail = (word: McpRemoteWord, detail: string): McpRemoteFailure => ({ ok: false, word, detail });
const tooLarge = (step: string): McpRemoteFailure => fail('service-answer-too-large', `${step}: the answer is over ${MCP_ANSWER_CAP_BYTES / 1024 / 1024} MiB`);

/** The most of a remote JSON-RPC error message a failure's detail carries, in UTF-8 bytes. */
export const MCP_RPC_MESSAGE_MAX_BYTES = 200;

/** A JSON-RPC error reply as a failure: its code and its message, masked by the egress profile and THEN cut at
 *  `MCP_RPC_MESSAGE_MAX_BYTES`, never inside a character (as the catalog pass treats a description, `oauthPolicy.ts#catalogOf`):
 *  a cut first could leave a raw prefix of a token-shaped string too short for any later masker to know. */
function rpcError(step: string, e: unknown): McpRemoteFailure {
  const code = isObject(e) && typeof e.code === 'number' ? e.code : 'unknown';
  const message = isObject(e) && typeof e.message === 'string'
    ? capUtf8(redactShapedCount('egress', e.message).text, MCP_RPC_MESSAGE_MAX_BYTES) : '';
  return fail('service-refused', `${step}: JSON-RPC error ${code}${message === '' ? '' : `: ${message}`}`);
}

const mediaOf = (contentType: string | null): string => (contentType ?? '').split(';')[0]!.trim().toLowerCase();

/** The complete events of an event-stream buffer: the parsed `data` of each (a comment, a keepalive or unparseable data is
 *  skipped), and the unconsumed rest, so the caller's buffer always moves past every block processed. */
function drainSse(buffer: string): { messages: unknown[]; rest: string } {
  let rest = buffer.replace(/\r\n?/g, '\n');
  const messages: unknown[] = [];
  for (;;) {
    const at = rest.indexOf('\n\n');
    if (at < 0) return { messages, rest };
    const block = rest.slice(0, at);
    rest = rest.slice(at + 2);
    const data = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n');
    if (data === '') continue;
    try {
      messages.push(JSON.parse(data));
    } catch {
      continue;
    }
  }
}

/** A message answers a request when it carries the request's id and is not itself a request (no `method`). */
const answersId = (m: unknown, id: number): m is Message => isObject(m) && m.id === id && m.method === undefined;

/** Read a body as a stream up to the cap, handing each decoded chunk to `onText`, which returns a result to stop at. */
async function readBody<T>(res: Response, onText: (text: string) => T | null, atEnd: () => T): Promise<T | 'over-cap'> {
  const declared = Number(res.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > MCP_ANSWER_CAP_BYTES) {
    res.body?.cancel().catch(() => undefined);
    return 'over-cap';
  }
  if (res.body === null) return atEnd();
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MCP_ANSWER_CAP_BYTES) {
      reader.cancel().catch(() => undefined);
      return 'over-cap';
    }
    const hit = onText(decoder.decode(value, { stream: true }));
    if (hit !== null) {
      reader.cancel().catch(() => undefined);
      return hit;
    }
  }
  const tail = onText(decoder.decode());
  return tail !== null ? tail : atEnd();
}

/** The adapter over an injected `fetch` (tests pass the real global one against the loopback fixture). */
export function mcpRemote(fetchImpl: typeof fetch, deadlineMs: number = MCP_DEADLINE_MS): McpRemote {
  /** The session id each service issued, by MCP URL; `''` is a service that issued none. This instance's own state. */
  const sessions = new Map<string, string>();
  let nextId = 1;

  /** One POST: the JSON-RPC message with `wantId` read from its answer (a JSON body or an event stream), or an empty 2xx. */
  async function post(url: string, token: string, signal: AbortSignal, body: Message, session: string | null, wantId: number | null): Promise<Posted> {
    const step = typeof body.method === 'string' ? body.method : 'request';
    const headers: Record<string, string> = {
      'user-agent': MCP_USER_AGENT, authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream',
    };
    if (session !== null) {
      headers['mcp-protocol-version'] = MCP_PROTOCOL_VERSION;
      if (session !== '') headers['mcp-session-id'] = session;
    }
    try {
      const res = await fetchImpl(url, { method: 'POST', headers, redirect: 'manual', signal, body: JSON.stringify(body) });
      if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) {
        res.body?.cancel().catch(() => undefined);
        return fail('service-refused', `${step}: HTTP ${res.status}, a redirect, not followed`);
      }
      if (res.status === 401) {
        res.body?.cancel().catch(() => undefined);
        return fail('service-unauthorized', `${step}: HTTP 401`);
      }
      if (res.status === 404 && session !== null && session !== '') {
        res.body?.cancel().catch(() => undefined);
        return { ok: false, gone: true };
      }
      if (res.status < 200 || res.status >= 300) {
        res.body?.cancel().catch(() => undefined);
        return fail('service-refused', `${step}: HTTP ${res.status}`);
      }
      const sessionId = res.headers.get('mcp-session-id');
      if (wantId === null) {
        res.body?.cancel().catch(() => undefined);
        return { ok: true, message: null, sessionId };
      }
      const isStream = mediaOf(res.headers.get('content-type')) === 'text/event-stream';
      let pending = '';
      /** The asked message among the events now complete; a `\r` ending the buffer is held back until the next chunk (or the end),
       *  so a `\r\n` split across two chunks stays one line ending. */
      const scan = (final: boolean): Message | null => {
        const held = !final && pending.endsWith('\r');
        const { messages, rest } = drainSse(held ? pending.slice(0, -1) : pending);
        pending = held ? `${rest}\r` : rest;
        return messages.find((m): m is Message => answersId(m, wantId)) ?? null;
      };
      const found = await readBody<Message | 'not-json'>(
        res,
        (text) => {
          pending += text;
          return isStream ? scan(false) : null;
        },
        () => {
          if (isStream) return scan(true) ?? 'not-json';
          try {
            const m: unknown = JSON.parse(pending);
            return answersId(m, wantId) ? m : 'not-json';
          } catch {
            return 'not-json';
          }
        },
      );
      if (found === 'over-cap') return tooLarge(step);
      if (found === 'not-json') return fail('service-refused', `${step}: no JSON-RPC answer to the request`);
      return { ok: true, message: found, sessionId };
    } catch {
      return signal.aborted ? fail('service-unreachable', `${step}: no answer within the deadline`) : fail('service-unreachable', `${step}: the request failed`);
    }
  }

  /** `initialize` and `initialized`; the session id kept on success. */
  async function initialize(row: McpRemoteRow, token: string, signal: AbortSignal): Promise<McpRemoteFailure | null> {
    const id = nextId++;
    const init = await post(row.mcpUrl, token, signal, {
      jsonrpc: '2.0', id, method: 'initialize',
      params: { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: MCP_USER_AGENT, version: '1' } },
    }, null, id);
    if (!init.ok) return 'gone' in init ? fail('service-refused', 'initialize: HTTP 404') : init;
    if (init.message === null || init.message.error !== undefined) return rpcError('initialize', init.message?.error);
    if (!isObject(init.message.result)) return fail('service-refused', 'initialize: no result');
    const session = init.sessionId ?? '';
    const noted = await post(row.mcpUrl, token, signal, { jsonrpc: '2.0', method: 'notifications/initialized' }, session, null);
    if (!noted.ok) return 'gone' in noted ? fail('service-refused', 'notifications/initialized: HTTP 404') : noted;
    sessions.set(row.mcpUrl, session);
    return null;
  }

  /** One JSON-RPC call over the service's session: initialize first when there is none, and once more when a 404 says it is lost. */
  async function rpc(row: McpRemoteRow, token: string, signal: AbortSignal, method: string, params: Message): Promise<{ ok: true; result: Message } | McpRemoteFailure> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!sessions.has(row.mcpUrl)) {
        const failed = await initialize(row, token, signal);
        if (failed !== null) return failed;
      }
      const id = nextId++;
      const posted = await post(row.mcpUrl, token, signal, { jsonrpc: '2.0', id, method, params }, sessions.get(row.mcpUrl)!, id);
      if (posted.ok) {
        if (posted.message === null || posted.message.error !== undefined) return rpcError(method, posted.message?.error);
        if (!isObject(posted.message.result)) return fail('service-refused', `${method}: no result`);
        return { ok: true, result: posted.message.result };
      }
      if (!('gone' in posted)) return posted;
      sessions.delete(row.mcpUrl);
    }
    return fail('service-refused', `${method}: the session was lost again after a new one was made`);
  }

  /** The call's one deadline: a signal aborted by a timer that is cleared when the call ends, or by the caller's own signal. */
  async function bounded<T>(outer: AbortSignal | undefined, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), deadlineMs);
    try {
      return await run(outer === undefined ? controller.signal : AbortSignal.any([controller.signal, outer]));
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    forget: (row) => { sessions.delete(row.mcpUrl); },

    listTools: (row, token, outer) => bounded(outer, async (signal) => {
      const tools: RemoteMcpTool[] = [];
      let dropped = 0;
      const seen = new Set<string>();
      let cursor: string | null = null;
      for (;;) {
        const r: Awaited<ReturnType<typeof rpc>> = await rpc(row, token, signal, 'tools/list', cursor === null ? {} : { cursor });
        if (!r.ok) return r;
        const page = r.result.tools;
        if (!Array.isArray(page)) return fail('service-refused', 'tools/list: no tools array');
        for (const t of page) {
          // One entry this client cannot offer (no name, or no object input schema) is skipped and counted, as the catalog pass
          // drops and counts a name it cannot make (review 4749 F8): it never takes the rest of the list away.
          if (!isObject(t) || typeof t.name !== 'string' || t.name === '' || !isObject(t.inputSchema)) {
            dropped++;
            continue;
          }
          tools.push({
            name: t.name, description: typeof t.description === 'string' ? t.description : '', inputSchema: t.inputSchema,
            annotations: isObject(t.annotations) ? t.annotations : null,
          });
        }
        // The cap counts every entry listed, a skipped one too, so a list of bad entries cannot run on past it.
        if (tools.length + dropped > MCP_MAX_TOOLS) return fail('service-answer-too-large', `tools/list: more than ${MCP_MAX_TOOLS} tools`);
        const next = r.result.nextCursor;
        if (next === undefined || next === null || next === '') return { ok: true as const, tools, dropped };
        if (typeof next !== 'string' || seen.has(next)) return fail('service-refused', 'tools/list: the cursor is not usable or repeats');
        seen.add(next);
        cursor = next;
      }
    }),

    callTool: (row, token, remoteName, args, outer) => bounded(outer, async (signal) => {
      const r = await rpc(row, token, signal, 'tools/call', { name: remoteName, arguments: args });
      if (!r.ok) return r;
      const { content, isError, structuredContent } = r.result;
      if (content !== undefined && !Array.isArray(content)) return fail('service-refused', 'tools/call: the content is not a list');
      return {
        ok: true as const,
        result: { content: content ?? [], isError: isError === true, ...(structuredContent === undefined ? {} : { structuredContent }) },
      };
    }),
  };
}
