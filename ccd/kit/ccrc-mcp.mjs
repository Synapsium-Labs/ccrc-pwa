// ccd/kit/ccrc-mcp.mjs — ccrc's credential gateway as a tool server (Kit W4, Task 11; spec 2026-11-27 §5).
//
// AN MCP STDIO SERVER WITH NO DEPENDENCY: newline-delimited JSON-RPC 2.0 on stdin and stdout (`initialize`,
// `notifications/initialized`, `ping`, `tools/list`, `tools/call`, and error -32601 for any other request). It rides the ccrc
// package (`bin/ccrc-mcp.mjs`, named by the package's `.mcp.json` as the server `ccrc`), so a kit launch loads it as a plugin's
// tool server and the model sees its tools as `mcp__plugin_ccrc_ccrc__<tool>`.
//
// `ccrc-api` INSIDE, AND NOTHING ELSE. Every request is one run of the closed client, `~/.local/bin/ccrc-api` by its absolute
// path from HOME (`CCRC_API_BIN`, an absolute path, overrides it for a test): `gateway tools` for `tools/list`, `gateway call
// --service <s> --tool <t> --json -` for `tools/call`, the tool's arguments on the child's stdin, never its argv. The client
// learns the launch (`CCRC_LAUNCH_ID` for a hand run, else the pane), reads the launch credential's value file itself and sends
// it as one header. THIS PROCESS HOLDS NO SERVICE CREDENTIAL, NO BOX TOKEN AND NO LAUNCH CREDENTIAL: it never reads the value
// file or the token file, and a child's stderr is never read (it is discarded), so nothing the client says about either can
// reach a frame. A launch credential is attribution and an accident guard on one Unix user, not a wall: any process of that
// user can read another's files and environment, so it is no wall against a session that goes looking. It makes a
// cross-session use impossible by accident, ties every gateway call to one launch rather than to a name any session can type,
// and is the shape the enterprise edition's per-user isolation makes a real boundary.
//
// THE ANSWERS. `tools/list` maps each gateway tool to `{name, description, inputSchema}`; a refusal, or any answer that is not a
// tool list, lists no tools, so a launch whose kit does not name a service sees none of its tools (and a call of one is still
// sent, so the gateway's own word answers it). A passthrough tool keeps its `description` and `inputSchema`. `tools/call`
// answers a passthrough service's answer (`{ok: true, mcp: {content, isError, structuredContent?}}`, Kit W5) as that MCP result,
// `{content, isError}` plus `structuredContent` when present: content items of type `text`, `image`, `resource` or
// `resource_link` pass unchanged, any other item (and any non-object item) is dropped, and an `mcp` whose `content` is no array
// or whose `isError` is no boolean is an `unreadable-answer`. Any other ok answer (Linear's) is the gateway's JSON as one text
// block, exactly as before; a refusal (`ok: false`) is a tool error whose text is the refusal word only, never its
// detail. A word outside ccrc's word grammar, a transport failure or an unreadable answer is a tool error with a word of this
// file's own (`refused`, `transport`, `unreadable-answer`, `client-missing`, `answer-too-large`). Nothing is written to stderr.
//
// Node built-ins only: `node:child_process`, `node:fs`, `node:path` and `node:url`.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** This server's version, as `initialize` answers it. */
export const CCRC_MCP_VERSION = '1';
/** The protocol version answered when the client names none this server can echo. */
export const DEFAULT_PROTOCOL_VERSION = '2025-06-18';
/** One client run's bound: the client's own curl bound is 30 s, so this is a backstop for a client that hangs before it. */
export const CALL_TIMEOUT_MS = 60_000;
/** The most one answer may hold; a larger one is killed and answered `answer-too-large`. */
export const MAX_ANSWER_BYTES = 8 * 1024 * 1024;
/** The longest request line read; a longer one is dropped to its newline and answered a parse error. */
export const MAX_LINE_BYTES = 8 * 1024 * 1024;
/** ccrc's refusal word grammar: what a tool error may carry. */
const WORD_RE = /^[a-z][a-z0-9-]{0,63}$/;
/** A service name as the gateway offers it (lowercase), and as the client's `GATEWAY_NAME_RE` takes it. */
const NAME_RE = /^[a-z][a-z0-9_]{0,63}$/;
/** A tool name: `<service>_<remote name>`, the remote name in letters, digits, `_` and `-` (`shared/gateway.ts#passthroughToolName`),
 *  as the client's `GATEWAY_TOOL_RE` takes it. The bound is a sane one; Claude Code's own limit is not enforced here. */
const TOOL_RE = /^[a-z][A-Za-z0-9_-]{0,63}$/;
/** The client's `transport` exit: no response arrived. */
const EXIT_TRANSPORT = 3;

const parseJson = (s) => { try { return JSON.parse(s); } catch { return undefined; } };
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The client's absolute path: `CCRC_API_BIN` when it is absolute, else `<HOME>/.local/bin/ccrc-api`; null when neither is. */
export function clientPath(env = process.env) {
  const over = env.CCRC_API_BIN;
  if (typeof over === 'string' && over !== '') return path.isAbsolute(over) ? over : null;
  const home = env.HOME;
  return typeof home === 'string' && path.isAbsolute(home) ? path.join(home, '.local', 'bin', 'ccrc-api') : null;
}

/** One run of the client: its stdout and exit code (`null` for a signal, a spawn failure or the bound). Its stderr is ignored,
 *  never read. `tooLarge` when the answer passed `MAX_ANSWER_BYTES` (the child is killed). */
function runClient(api, argv, env, stdin) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(api, argv, { env, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch {
      resolve({ code: null, stdout: '', tooLarge: false });
      return;
    }
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    let done = false;
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, stdout: Buffer.concat(chunks).toString('utf8'), tooLarge });
    };
    const timer = setTimeout(() => { child.kill('SIGKILL'); finish(null); }, CALL_TIMEOUT_MS);
    child.stdout.on('data', (c) => {
      size += c.length;
      if (size > MAX_ANSWER_BYTES) { tooLarge = true; child.kill('SIGKILL'); return; }
      chunks.push(c);
    });
    child.on('error', () => finish(null));
    child.on('close', (code) => finish(typeof code === 'number' ? code : null));
    child.stdin.on('error', () => {});
    child.stdin.end(stdin ?? '');
  });
}

/** What a client run answered: `{ok: true, value}` for a JSON answer that is no refusal, `{ok: false, word}` otherwise. */
function answerOf(r) {
  if (r.tooLarge) return { ok: false, word: 'answer-too-large' };
  if (r.code === EXIT_TRANSPORT) return { ok: false, word: 'transport' };
  const v = parseJson(r.stdout.trim());
  if (!isPlain(v)) return { ok: false, word: 'unreadable-answer' };
  if (v.ok === false) return { ok: false, word: typeof v.error === 'string' && WORD_RE.test(v.error) ? v.error : 'refused' };
  if (r.code !== 0) return { ok: false, word: 'unreadable-answer' };
  return { ok: true, value: v, text: r.stdout.trim() };
}

/** The content item types a passthrough result may carry on to the model; any other item is dropped. */
const MCP_CONTENT_TYPES = ['text', 'image', 'resource', 'resource_link'];

/** A passthrough answer's `mcp` member as an MCP tool result: `{content, isError}` plus `structuredContent` when present, or null
 *  when it is unreadable. Content items of an unknown `type`, and items that are no plain object, are dropped (an empty list
 *  stays an answer). The stricter reading: `content` that is no array, or an `isError` that is no boolean, is unreadable (the
 *  gateway always sends both), never defaulted. */
function mcpResultOf(mcp) {
  if (!isPlain(mcp) || !Array.isArray(mcp.content) || typeof mcp.isError !== 'boolean') return null;
  const content = mcp.content.filter((i) => isPlain(i) && MCP_CONTENT_TYPES.includes(i.type));
  return { content, isError: mcp.isError, ...(mcp.structuredContent === undefined ? {} : { structuredContent: mcp.structuredContent }) };
}

/** The gateway: its client, the children's environment, and the service of each tool the last list named. */
export function createGateway(opts = {}) {
  const env = opts.env ?? { ...process.env };
  const api = opts.api !== undefined ? opts.api : clientPath(env);
  const services = new Map();

  const run = (argv, stdin) => (api === null ? Promise.resolve({ code: null, stdout: '', tooLarge: false, missing: true }) : runClient(api, argv, env, stdin));

  /** The launch's tools, mapped for MCP; none on any refusal or unreadable answer. */
  async function list() {
    const r = await run(['gateway', 'tools'], '');
    if (r.missing) return [];
    const a = answerOf(r);
    if (!a.ok || !Array.isArray(a.value.tools)) return [];
    const out = [];
    services.clear();
    for (const t of a.value.tools) {
      if (!isPlain(t) || typeof t.name !== 'string' || !TOOL_RE.test(t.name) || typeof t.service !== 'string' || !NAME_RE.test(t.service)) continue;
      services.set(t.name, t.service);
      out.push({
        name: t.name,
        description: typeof t.description === 'string' ? t.description : (isPlain(t.inputSchema) && typeof t.inputSchema.description === 'string' ? t.inputSchema.description : t.name),
        inputSchema: isPlain(t.inputSchema) ? t.inputSchema : { type: 'object' },
      });
    }
    return out;
  }

  /** One tool call: `{isError, text}`. The arguments go on the client's stdin as one JSON object. The service is the one the
   *  last list named for the tool, else the name's part before its first `_` (the gateway names its tools `<service>_<verb>`):
   *  a tool the list did not offer is still asked, so the gateway's own word (`kit-lacks-service`, `hand-write-refused`,
   *  `launch-credential-missing`, `unknown-tool`, …) is what the model reads, never a guess of this file's. */
  async function call(name, args) {
    if (typeof name !== 'string' || !TOOL_RE.test(name)) return { isError: true, text: 'unknown-tool' };
    if (args !== undefined && args !== null && !isPlain(args)) return { isError: true, text: 'bad-request' };
    const service = services.get(name) ?? name.split('_')[0];
    if (!NAME_RE.test(service)) return { isError: true, text: 'unknown-tool' };
    const r = await run(['gateway', 'call', '--service', service, '--tool', name, '--json', '-'], JSON.stringify(args ?? {}));
    if (r.missing) return { isError: true, text: 'client-missing' };
    const a = answerOf(r);
    if (!a.ok) return { isError: true, text: a.word };
    if (a.value.mcp !== undefined) {
      const result = mcpResultOf(a.value.mcp);
      return result === null ? { isError: true, text: 'unreadable-answer' } : { isError: result.isError, result };
    }
    return { isError: false, text: a.text };
  }

  return { list, call };
}

/** The JSON-RPC server over `input` and `output`. Every answer is a fixed shape; a parse error quotes nothing. Answers `idle()`,
 *  a promise that settles once every request read so far has been answered. */
export function serve(gateway, input, output) {
  const send = (m) => { try { output.write(`${JSON.stringify(m)}\n`); } catch { /* the reader is gone */ } };
  let pending = 0;
  let wake = [];
  const track = (p) => {
    pending += 1;
    p.finally(() => {
      pending -= 1;
      if (pending === 0) { const w = wake; wake = []; for (const f of w) f(); }
    });
  };
  const handle = (line) => {
    if (line.trim() === '') return;
    const m = parseJson(line);
    if (!isPlain(m)) { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); return; }
    const id = m.id;
    const hasId = typeof id === 'string' || typeof id === 'number';
    const method = m.method;
    if (typeof method !== 'string') {
      if (hasId) send({ jsonrpc: '2.0', id, error: { code: -32600, message: 'invalid request' } });
      return;
    }
    if (!hasId) return;   // a notification (`notifications/initialized` and any other) is answered by nothing
    if (method === 'initialize') {
      const asked = isPlain(m.params) ? m.params.protocolVersion : undefined;
      const v = typeof asked === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(asked) ? asked : DEFAULT_PROTOCOL_VERSION;
      send({ jsonrpc: '2.0', id, result: { protocolVersion: v, capabilities: { tools: {} }, serverInfo: { name: 'ccrc', version: CCRC_MCP_VERSION } } });
    } else if (method === 'ping') {
      send({ jsonrpc: '2.0', id, result: {} });
    } else if (method === 'tools/list') {
      track(gateway.list().then(
        (tools) => send({ jsonrpc: '2.0', id, result: { tools } }),
        () => send({ jsonrpc: '2.0', id, result: { tools: [] } }),
      ));
    } else if (method === 'tools/call') {
      const p = isPlain(m.params) ? m.params : {};
      track(gateway.call(p.name, p.arguments).then(
        (r) => send({ jsonrpc: '2.0', id, result: r.result ?? { content: [{ type: 'text', text: r.text }], isError: r.isError } }),
        () => send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'internal' }], isError: true } }),
      ));
    } else {
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'method not found' } });
    }
  };
  let buf = '';
  let dropping = false;   // inside a line past MAX_LINE_BYTES: everything up to its newline is dropped
  input.setEncoding('utf8');
  input.on('data', (d) => {
    buf += d;
    let n;
    while ((n = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, n); buf = buf.slice(n + 1);
      if (dropping) dropping = false; else handle(line);
    }
    if (buf.length > MAX_LINE_BYTES) {
      buf = '';
      if (!dropping) { dropping = true; send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); }
    }
  });
  input.on('end', () => { if (!dropping && buf !== '') { const line = buf; buf = ''; handle(line); } });
  return { idle: () => (pending === 0 ? Promise.resolve() : new Promise((r) => { wake.push(r); })) };
}

/** Started as a program: serve stdin and stdout, and exit once stdin has closed and every request read has been answered. */
function main() {
  const server = serve(createGateway(), process.stdin, process.stdout);
  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    void server.idle().then(() => process.exit(0));
  };
  process.stdin.on('end', close);
  process.stdin.on('close', close);
}

/** Started as a program: real paths on both sides, since `import.meta.url` is the real path and the plugin root may be a link. */
function startedAsProgram() {
  try { return process.argv[1] !== undefined && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href; } catch { return false; }
}
if (startedAsProgram()) main();
