// Kit W5, Task 5 (plan docs/superpowers/plans/2026-12-02-kit-w5-oauth.md): a loopback MCP server (streamable HTTP, JSON-RPC over
// POST) for the passthrough client's tests, so nothing in a test reaches a real service. Node `http` on 127.0.0.1, port 0.
// It serves `initialize` (which mints an `Mcp-Session-Id`), `notifications/initialized` (202), `tools/list` (paged by a cursor)
// and `tools/call` (echoing its arguments), checks the bearer on every request and records each request with its headers.
// Switches choose how an answer is carried (`application/json` or `text/event-stream`) and bend the server: redirect, a stream
// that never sends the asked id, an answer past 1 MiB, a session lost on every later request, a repeating cursor, a JSON-RPC
// error.
//
// The bearer it accepts is a distinctive string made per server; `secrets()` lists it so a test can scan answers and console
// lines for it. Task 7 reuses this file.
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

export type McpFixtureMode = 'ok' | 'redirect' | 'stall-sse' | 'oversize' | 'lose-session' | 'cursor-loop' | 'rpc-error' | 'unauthorized-always'
  | 'oversize-chunked' | 'oversize-sse' | 'colliding-request' | 'forbidden' | 'bad-tool-no-name' | 'bad-tool-schema' | 'rich';

export interface McpFixtureSwitches {
  /** How an answer to a call is carried (`json` by default). */
  answer?: 'json' | 'sse';
  mode?: McpFixtureMode;
  /** A service that issues no `Mcp-Session-Id` and accepts calls without one. */
  sessionless?: boolean;
  /** How many tools the server lists in all (3 by default) and how many to a page (2 by default). */
  toolCount?: number;
  pageSize?: number;
  /** Bearers accepted beside the server's own (Task 6): a sign-in's tests pass the OAuth fixture's `accessLive`, so the token
   *  the sign-in was issued is the one this server takes. */
  acceptToken?: (bearer: string) => boolean;
  /** Task 7: the tools `tools/list` marks `readOnlyHint: true` (every other tool is listed unmarked, a write). */
  readOnlyTools?: readonly string[];
  /** Task 7: a second text item every `tools/call` answer carries after its echo (a planted string the answer must not carry back). */
  callText?: string;
  /** Task 7: the message of the `rpc-error` mode's JSON-RPC error (`invalid params` by default). */
  rpcErrorMessage?: string;
  /** Task 7 fix round 1: the description every listed tool carries (`tool number <i>` by default): a planted string. */
  description?: string;
  /** Task 7 fix round 1: `tools/call` answers `isError: true` (the tool's own error). */
  callIsError?: boolean;
}

export interface McpFixtureRequest {
  method: string;
  path: string;
  headers: http.IncomingHttpHeaders;
  body: string;
  /** The JSON-RPC method of the body, when it parsed. */
  rpc: string | null;
}

export interface McpFixture {
  /** `http://127.0.0.1:<port>/mcp`. */
  mcpUrl: string;
  /** The bearer this server accepts. */
  token: string;
  redirectTargetPath: string;
  requests: McpFixtureRequest[];
  set(switches: McpFixtureSwitches): void;
  /** Forget every session, so the next request carrying one is answered 404. */
  dropSessions(): void;
  secrets(): string[];
  close(): Promise<void>;
}

type RpcMsg = { id?: unknown; method?: unknown; params?: Record<string, unknown> };

/** Start a fixture MCP server on 127.0.0.1, port 0. */
export async function start(opts: McpFixtureSwitches = {}): Promise<McpFixture> {
  let sw: McpFixtureSwitches = { answer: 'json', mode: 'ok', toolCount: 3, pageSize: 2, ...opts };
  const token = `fixture-mcp-bearer-${randomUUID()}`;
  const requests: McpFixtureRequest[] = [];
  const sessions = new Set<string>();
  const mcpPath = '/mcp';
  const redirectTargetPath = '/redirect-target';

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const u = new URL(req.url ?? '/', 'http://127.0.0.1');
      const body = Buffer.concat(chunks).toString('utf8');
      let msg = null as RpcMsg | null;
      try {
        msg = JSON.parse(body) as RpcMsg;
      } catch {
        msg = null;
      }
      requests.push({ method: req.method ?? '', path: u.pathname, headers: req.headers, body, rpc: typeof msg?.method === 'string' ? msg.method : null });
      handle(req, res, u, msg);
    });
  });
  const origin = await new Promise<string>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`));
  });

  const reply = (res: http.ServerResponse, id: unknown, payload: { result: unknown } | { error: { code: number; message: string } }, headers: http.OutgoingHttpHeaders = {}): void => {
    const message = { jsonrpc: '2.0', id, ...payload };
    const PAD = 'x'.repeat(64 * 1024);
    if (sw.mode === 'oversize-chunked') {
      // JSON with no length header: only the running byte count can see it pass the cap.
      res.writeHead(200, { 'content-type': 'application/json', 'transfer-encoding': 'chunked', ...headers });
      res.write(`{"jsonrpc":"2.0","id":${JSON.stringify(id)},"result":{"pad":"`);
      for (let i = 0; i < 20 && !res.destroyed; i++) res.write(PAD);
      res.end('"}}');
      return;
    }
    if (sw.mode === 'oversize-sse') {
      // An event stream that sends well over 1 MiB and never the asked id.
      res.writeHead(200, { 'content-type': 'text/event-stream', ...headers });
      for (let i = 0; i < 20 && !res.destroyed; i++) res.write(`data: ${JSON.stringify({ jsonrpc: '2.0', id: 'someone-else', result: { pad: PAD } })}\n\n`);
      res.end();
      return;
    }
    if (sw.mode === 'colliding-request') {
      // A server-to-client request carrying the asked id comes before the real answer.
      res.writeHead(200, { 'content-type': 'text/event-stream', ...headers });
      res.write(`data: ${JSON.stringify({ jsonrpc: '2.0', id, method: 'sampling/createMessage', params: {} })}\n\n`);
      res.write(`data: ${JSON.stringify(message)}\n\n`);
      res.end();
      return;
    }
    if (sw.mode === 'stall-sse') {
      res.writeHead(200, { 'content-type': 'text/event-stream', ...headers });
      res.write(`data: ${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/message', params: {} })}\n\n`);
      res.write(`data: ${JSON.stringify({ jsonrpc: '2.0', id: 'someone-else', result: {} })}\n\n`);
      return; // never sends the asked id and never ends; close() ends the socket
    }
    if (sw.answer === 'sse') {
      res.writeHead(200, { 'content-type': 'text/event-stream', ...headers });
      res.write(': keepalive\n\n');
      res.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 'someone-else', result: {} })}\n\n`);
      res.write(`event: message\ndata: ${JSON.stringify(message)}\n\n`);
      res.end();
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json', ...headers });
    res.end(JSON.stringify(message));
  };

  const handle = (req: http.IncomingMessage, res: http.ServerResponse, u: URL, msg: RpcMsg | null): void => {
    if (u.pathname === redirectTargetPath) {
      res.writeHead(200).end('reached');
      return;
    }
    if (u.pathname !== mcpPath || req.method !== 'POST' || msg === null) {
      res.writeHead(404).end();
      return;
    }
    if (sw.mode === 'redirect') {
      res.writeHead(302, { location: `${origin}${redirectTargetPath}` }).end();
      return;
    }
    const auth = req.headers.authorization ?? '';
    const bearerOk = auth === `Bearer ${token}` || (auth.startsWith('Bearer ') && sw.acceptToken?.(auth.slice('Bearer '.length)) === true);
    if (sw.mode === 'unauthorized-always' || !bearerOk) {
      res.writeHead(401, { 'www-authenticate': 'Bearer' }).end();
      return;
    }
    if (sw.mode === 'forbidden') {
      res.writeHead(403).end();
      return;
    }
    if (msg.method === 'initialize') {
      const sid = `fixture-session-${randomUUID()}`;
      sessions.add(sid);
      reply(res, msg.id, { result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' } } }, sw.sessionless === true ? {} : { 'mcp-session-id': sid });
      return;
    }
    const sid = req.headers['mcp-session-id'];
    const live = sw.sessionless === true || (typeof sid === 'string' && sessions.has(sid));
    if (live && msg.method === 'notifications/initialized') {
      res.writeHead(202).end();
      return;
    }
    // `lose-session` accepts the handshake and loses the session on every call after it.
    if (sw.mode === 'lose-session' || !live) {
      res.writeHead(404).end();
      return;
    }
    if (sw.mode === 'rpc-error') {
      reply(res, msg.id, { error: { code: -32602, message: sw.rpcErrorMessage ?? 'invalid params' } });
      return;
    }
    if (msg.method === 'tools/list') {
      const total = sw.toolCount ?? 3;
      const size = sw.pageSize ?? 2;
      const cursor = typeof msg.params?.cursor === 'string' ? msg.params.cursor : null;
      const from = cursor === null ? 0 : Number(cursor.replace('c', ''));
      const tools = [];
      for (let i = from; i < Math.min(total, from + size); i++) {
        const tool: Record<string, unknown> = { name: `tool-${i}`, description: sw.mode === 'oversize' ? 'x'.repeat(1_200_000) : sw.description ?? `tool number ${i}`, inputSchema: { type: 'object', properties: {} } };
        // The two bad-tool modes bend `tool-1` alone, so a list holds one bad entry among good ones (review 4749 F8).
        if (sw.mode === 'bad-tool-no-name' && i === 1) delete tool.name;
        if (sw.mode === 'bad-tool-schema' && i === 1) tool.inputSchema = 'not an object';
        if (sw.mode === 'rich') {
          delete tool.description;
          tool.annotations = { readOnlyHint: true };
        }
        if (sw.readOnlyTools?.includes(`tool-${i}`) === true) tool.annotations = { readOnlyHint: true };
        tools.push(tool);
      }
      const next = sw.mode === 'cursor-loop' ? 'c0' : from + size < total ? `c${from + size}` : undefined;
      reply(res, msg.id, { result: { tools, ...(next === undefined ? {} : { nextCursor: next }) } });
      return;
    }
    if (msg.method === 'tools/call') {
      const big = sw.mode === 'oversize';
      const echo = { type: 'text', text: big ? 'x'.repeat(1_200_000) : JSON.stringify({ name: msg.params?.name, arguments: msg.params?.arguments }) };
      const content = sw.callText === undefined ? [echo] : [echo, { type: 'text', text: sw.callText }];
      reply(res, msg.id, { result: { content, isError: sw.callIsError === true, ...(sw.mode === 'rich' ? { structuredContent: { ok: 1 } } : {}) } });
      return;
    }
    reply(res, msg.id, { error: { code: -32601, message: 'method not found' } });
  };

  return {
    mcpUrl: `${origin}${mcpPath}`,
    token,
    redirectTargetPath,
    requests,
    set(s) { sw = { ...sw, ...s }; },
    dropSessions() { sessions.clear(); },
    secrets: () => [token],
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
}
