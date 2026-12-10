// Kit W5, Task 5 (plan docs/superpowers/plans/2026-12-02-kit-w5-oauth.md): the MCP passthrough client (L3) against the loopback
// fixture MCP server, through the real global `fetch`. A list over pages, a call answered as an event stream, a 401 that answers
// `service-unauthorized`, a stream that never sends the asked id ending at the deadline, a 302 not followed, a lost session
// re-initialized once and not twice. The bearer travels only in `Authorization`, and every answer and console line is scanned
// for it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REDACTED } from '../src/coord/redact.js';
import { mcpRemote, MCP_ANSWER_CAP_BYTES, MCP_PROTOCOL_VERSION, MCP_RPC_MESSAGE_MAX_BYTES } from '../src/kit/mcpRemote.js';
import { start, type McpFixture } from './fixtures/mcpFixtureServer.js';

let fx: McpFixture;
let lines: string[];
const answers: unknown[] = [];

beforeEach(async () => {
  fx = await start();
  lines = [];
  for (const k of ['log', 'warn', 'error', 'info', 'debug'] as const) {
    vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
  }
});

afterEach(async () => {
  // Nothing the client answered, and no console line, holds the fixture's bearer.
  const text = JSON.stringify(answers) + lines.join('\n');
  for (const s of fx.secrets()) expect(text).not.toContain(s);
  answers.length = 0;
  vi.restoreAllMocks();
  await fx.close();
});

const row = () => ({ mcpUrl: fx.mcpUrl });
const keep = <T>(a: T): T => {
  answers.push(a);
  return a;
};
const rpcs = (): (string | null)[] => fx.requests.map((r) => r.rpc);

describe('listTools', () => {
  it('lists across two pages after initialize and initialized', async () => {
    const a = keep(await mcpRemote(fetch).listTools(row(), fx.token));
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.tools.map((t) => t.name)).toEqual(['tool-0', 'tool-1', 'tool-2']);
    expect(a.tools[0]).toEqual({ name: 'tool-0', description: 'tool number 0', inputSchema: { type: 'object', properties: {} }, annotations: null });
    expect(rpcs()).toEqual(['initialize', 'notifications/initialized', 'tools/list', 'tools/list']);
  });

  it('sends the bearer only in Authorization, never in the URL, and the protocol version after initialize', async () => {
    keep(await mcpRemote(fetch).listTools(row(), fx.token));
    for (const r of fx.requests) {
      expect(r.headers.authorization).toBe(`Bearer ${fx.token}`);
      expect(r.path).not.toContain(fx.token);
      expect(r.body).not.toContain(fx.token);
    }
    const [init, ...rest] = fx.requests;
    expect(init!.headers['mcp-protocol-version']).toBeUndefined();
    for (const r of rest) {
      expect(r.headers['mcp-protocol-version']).toBe(MCP_PROTOCOL_VERSION);
      expect(r.headers['mcp-session-id']).toMatch(/^fixture-session-/);
    }
    expect(MCP_PROTOCOL_VERSION).toBe('2025-06-18');
  });

  it('answers service-answer-too-large past 200 tools and on a repeated cursor refuses', async () => {
    fx.set({ toolCount: 201, pageSize: 100 });
    const big = keep(await mcpRemote(fetch).listTools(row(), fx.token));
    expect(big).toMatchObject({ ok: false, word: 'service-answer-too-large' });
    fx.set({ mode: 'cursor-loop', toolCount: 10, pageSize: 2 });
    const loop = keep(await mcpRemote(fetch).listTools(row(), fx.token));
    expect(loop).toMatchObject({ ok: false, word: 'service-refused' });
  });

  it('answers service-answer-too-large for a JSON answer over 1 MiB', async () => {
    fx.set({ mode: 'oversize' });
    const a = keep(await mcpRemote(fetch).listTools(row(), fx.token));
    expect(a).toMatchObject({ ok: false, word: 'service-answer-too-large' });
    expect(MCP_ANSWER_CAP_BYTES).toBe(1024 * 1024);
  });

  it('answers a JSON-RPC error as service-refused with its code', async () => {
    fx.set({ mode: 'rpc-error' });
    const a = keep(await mcpRemote(fetch).listTools(row(), fx.token));
    expect(a).toMatchObject({ ok: false, word: 'service-refused' });
    if (!a.ok) expect(a.detail).toContain('-32602');
  });

  it("masks the remote's message before it cuts it, so a token straddling the cut leaves no raw prefix (review 4749 F2)", async () => {
    // An opaque token (no known prefix): the egress profile knows it only as a run of 32 or more such characters.
    const shaped = 'Kq3Vw8Zr2Lm5Tn7Bx4Hc9Dp6'.repeat(2);
    // The token begins 20 characters before the 200-byte cut: a cut first would keep 20 characters of it raw, a run too short
    // for any later masker to know.
    fx.set({ mode: 'rpc-error', rpcErrorMessage: `${'x '.repeat(90)}${shaped} and more text after it` });
    const a = keep(await mcpRemote(fetch).listTools(row(), fx.token));
    expect(a).toMatchObject({ ok: false, word: 'service-refused' });
    if (a.ok) return;
    expect(a.detail).not.toContain(shaped);
    for (let n = 16; n <= shaped.length; n++) expect(a.detail, `a ${n}-character prefix survived`).not.toContain(shaped.slice(0, n));
    expect(a.detail).toContain(REDACTED);
    expect(a.detail.length).toBeLessThanOrEqual('tools/list: JSON-RPC error -32602: '.length + MCP_RPC_MESSAGE_MAX_BYTES);
  });
});

describe('callTool', () => {
  it('reads a call answered as an event stream, the first message whose id matches', async () => {
    fx.set({ answer: 'sse' });
    const a = keep(await mcpRemote(fetch).callTool(row(), fx.token, 'tool-1', { q: 'one' }));
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.result.isError).toBe(false);
    expect(JSON.parse((a.result.content[0] as { text: string }).text)).toEqual({ name: 'tool-1', arguments: { q: 'one' } });
  });

  it('reads a call answered as JSON', async () => {
    const a = keep(await mcpRemote(fetch).callTool(row(), fx.token, 'tool-0', {}));
    expect(a).toMatchObject({ ok: true, result: { isError: false } });
  });

  it('answers a 401 as service-unauthorized', async () => {
    const a = keep(await mcpRemote(fetch).callTool(row(), `${fx.token}-wrong`, 'tool-0', {}));
    expect(a).toMatchObject({ ok: false, word: 'service-unauthorized' });
    expect(rpcs()).toEqual(['initialize']);
  });

  it('ends a stream that never sends the id at the deadline as service-unreachable', async () => {
    fx.set({ mode: 'stall-sse' });
    const started = Date.now();
    const a = keep(await mcpRemote(fetch, 400).listTools(row(), fx.token));
    expect(a).toMatchObject({ ok: false, word: 'service-unreachable' });
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('does not follow a 302', async () => {
    fx.set({ mode: 'redirect' });
    const a = keep(await mcpRemote(fetch).callTool(row(), fx.token, 'tool-0', {}));
    expect(a).toMatchObject({ ok: false, word: 'service-refused' });
    if (!a.ok) expect(a.detail).toContain('302');
    expect(fx.requests.map((r) => r.path)).not.toContain(fx.redirectTargetPath);
  });

  it('answers a refused connection as service-unreachable', async () => {
    const url = fx.mcpUrl;
    await fx.close();
    const a = keep(await mcpRemote(fetch).callTool({ mcpUrl: url }, fx.token, 'tool-0', {}));
    expect(a).toMatchObject({ ok: false, word: 'service-unreachable' });
    fx = await start();
  });
});

describe('the session', () => {
  it('keeps the session across calls and initializes once', async () => {
    const m = mcpRemote(fetch);
    keep(await m.callTool(row(), fx.token, 'tool-0', {}));
    keep(await m.callTool(row(), fx.token, 'tool-1', {}));
    expect(rpcs().filter((r) => r === 'initialize')).toHaveLength(1);
  });

  it('re-initializes once when the session is lost and the call then succeeds', async () => {
    const m = mcpRemote(fetch);
    keep(await m.callTool(row(), fx.token, 'tool-0', {}));
    fx.dropSessions();
    const a = keep(await m.callTool(row(), fx.token, 'tool-0', {}));
    expect(a.ok).toBe(true);
    expect(rpcs().filter((r) => r === 'initialize')).toHaveLength(2);
  });

  it('re-initializes once and not twice when every later request is a 404', async () => {
    fx.set({ mode: 'lose-session' });
    const a = keep(await mcpRemote(fetch).callTool(row(), fx.token, 'tool-0', {}));
    expect(a).toMatchObject({ ok: false, word: 'service-refused' });
    expect(rpcs().filter((r) => r === 'initialize')).toHaveLength(2);
  });

  it('works across two calls with a service that issues no session id', async () => {
    fx.set({ sessionless: true });
    const m = mcpRemote(fetch);
    expect((keep(await m.callTool(row(), fx.token, 'tool-0', {}))).ok).toBe(true);
    expect((keep(await m.callTool(row(), fx.token, 'tool-1', {}))).ok).toBe(true);
    expect(rpcs().filter((r) => r === 'initialize')).toHaveLength(1);
    for (const r of fx.requests) expect(r.headers['mcp-session-id']).toBeUndefined();
  });

  it('forget drops the session kept for the MCP URL: the next call initializes anew and never sends the old id (final review M4)', async () => {
    const m = mcpRemote(fetch);
    keep(await m.callTool(row(), fx.token, 'tool-0', {}));
    const old = fx.requests.at(-1)!.headers['mcp-session-id'];
    expect(old).toMatch(/^fixture-session-/);
    m.forget(row());
    fx.requests.length = 0;
    expect((keep(await m.callTool(row(), fx.token, 'tool-1', {}))).ok).toBe(true);
    expect(rpcs()).toEqual(['initialize', 'notifications/initialized', 'tools/call']);
    for (const r of fx.requests) expect(r.headers['mcp-session-id']).not.toBe(old);
    // Another MCP URL's session is not touched, and forgetting one never held is nothing.
    m.forget({ mcpUrl: `${fx.mcpUrl}/other` });
    fx.requests.length = 0;
    expect((keep(await m.callTool(row(), fx.token, 'tool-1', {}))).ok).toBe(true);
    expect(rpcs()).toEqual(['tools/call']);
  });

  it("an outer signal the caller aborts ends the call at once, inside the adapter's own deadline (final review I2)", async () => {
    fx.set({ mode: 'stall-sse' });
    const outer = new AbortController();
    const started = Date.now();
    setTimeout(() => outer.abort(), 200);
    const a = keep(await mcpRemote(fetch, 60_000).listTools(row(), fx.token, outer.signal));
    expect(a).toMatchObject({ ok: false, word: 'service-unreachable' });
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('answers a 404 with no session held as a plain service-refused, with no second initialize', async () => {
    fx.set({ sessionless: true, mode: 'lose-session' });
    const a = keep(await mcpRemote(fetch).callTool(row(), fx.token, 'tool-0', {}));
    expect(a).toMatchObject({ ok: false, word: 'service-refused' });
    if (!a.ok) expect(a.detail).toContain('404');
    expect(rpcs().filter((r) => r === 'initialize')).toHaveLength(1);
  });
});

describe('the answer cap past the length header', () => {
  it('answers service-answer-too-large for chunked JSON over 1 MiB with no Content-Length', async () => {
    fx.set({ mode: 'oversize-chunked' });
    const a = keep(await mcpRemote(fetch).callTool(row(), fx.token, 'tool-0', {}));
    expect(a).toMatchObject({ ok: false, word: 'service-answer-too-large' });
  });

  it('answers service-answer-too-large for an event stream over 1 MiB that never sends the id', async () => {
    fx.set({ mode: 'oversize-sse' });
    const a = keep(await mcpRemote(fetch).callTool(row(), fx.token, 'tool-0', {}));
    expect(a).toMatchObject({ ok: false, word: 'service-answer-too-large' });
  });
});

describe('what the remote answers', () => {
  it('answers a 403 as service-refused', async () => {
    fx.set({ mode: 'forbidden' });
    const a = keep(await mcpRemote(fetch).listTools(row(), fx.token));
    expect(a).toMatchObject({ ok: false, word: 'service-refused' });
    if (!a.ok) expect(a.detail).toContain('403');
  });

  it('skips and counts a tool with no name or a non-object input schema, and lists the rest (review 4749 F8)', async () => {
    for (const mode of ['bad-tool-no-name', 'bad-tool-schema'] as const) {
      fx.set({ mode });
      const a = keep(await mcpRemote(fetch).listTools(row(), fx.token));
      expect(a.ok, mode).toBe(true);
      if (!a.ok) return;
      expect(a.tools.map((t) => t.name), mode).toEqual(['tool-0', 'tool-2']);
      expect(a.dropped, mode).toBe(1);
    }
  });

  it('counts a skipped entry against the 200-tool cap', async () => {
    fx.set({ mode: 'bad-tool-schema', toolCount: 201, pageSize: 100 });
    expect(keep(await mcpRemote(fetch).listTools(row(), fx.token))).toMatchObject({ ok: false, word: 'service-answer-too-large' });
    fx.set({ mode: 'bad-tool-schema', toolCount: 200, pageSize: 100 });
    expect(keep(await mcpRemote(fetch).listTools(row(), fx.token))).toMatchObject({ ok: true, dropped: 1 });
  });

  it('reads a missing description as empty and passes annotations and structuredContent through', async () => {
    fx.set({ mode: 'rich' });
    const m = mcpRemote(fetch);
    const l = keep(await m.listTools(row(), fx.token));
    expect(l.ok && l.tools[0]).toMatchObject({ name: 'tool-0', description: '', annotations: { readOnlyHint: true } });
    const c = keep(await m.callTool(row(), fx.token, 'tool-0', {}));
    expect(c.ok && c.result.structuredContent).toEqual({ ok: 1 });
  });

  it('does not take a server request carrying the asked id as the answer', async () => {
    fx.set({ mode: 'colliding-request' });
    const a = keep(await mcpRemote(fetch).callTool(row(), fx.token, 'tool-0', {}));
    expect(a).toMatchObject({ ok: true, result: { isError: false } });
  });
});

describe('the event stream parser', () => {
  /** A fetch that answers initialize and the notification, then streams the given chunks as the call's answer. */
  const streaming = (chunks: (id: number) => string[]): typeof fetch => (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { id?: number; method: string };
    if (body.method === 'initialize') return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: {} }), { headers: { 'content-type': 'application/json' } });
    if (body.method === 'notifications/initialized') return new Response(null, { status: 202 });
    const enc = new TextEncoder();
    const parts = chunks(body.id!);
    return new Response(new ReadableStream({
      start(c) {
        for (const p of parts) c.enqueue(enc.encode(p));
        c.close();
      },
    }), { headers: { 'content-type': 'text/event-stream' } });
  }) as unknown as typeof fetch;

  it('keeps a CRLF split across two chunks as one line ending', async () => {
    // Two `data:` lines make one JSON text; a split CRLF read as two line endings would break the event in the middle.
    const f = streaming((id) => [`data: {"jsonrpc":"2.0",\r`, `\ndata: "id":${id},"result":{"content":[],"isError":false}}\r\n\r\n`]);
    const a = await mcpRemote(f).callTool(row(), 'fixture-token-unused', 'tool-0', {});
    expect(a).toMatchObject({ ok: true, result: { isError: false } });
  });

  it('skips comments and unparseable events and still finds the answer', async () => {
    const f = streaming((id) => [': keepalive\n\n', 'data: not json\n\n', `data: {"jsonrpc":"2.0","id":${id},"result":{"content":[],"isError":true}}\n\n`]);
    const a = await mcpRemote(f).callTool(row(), 'fixture-token-unused', 'tool-0', {});
    expect(a).toMatchObject({ ok: true, result: { isError: true } });
  });
});
