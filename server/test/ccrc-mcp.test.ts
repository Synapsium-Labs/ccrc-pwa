// Kit W4, Task 11 (plan docs/superpowers/plans/2026-12-02-kit-w4-gateway.md, Review Focus 5 and 6): `ccrc-mcp`, the credential
// gateway's tool server, end to end. A REAL `ccd/kit/ccrc-mcp.mjs` process talks newline-delimited JSON-RPC with this file; it runs
// the REAL `ccd/ccrc-api` (at `<HOME>/.local/bin/ccrc-api`, its default path, a link to the repository's client) in a fixture HOME,
// whose `agent.env` names a loopback Fastify server built by `buildServer` over the Linear proxy rig (a Linear stand-in, the real
// `linearProxyAnswer`), and whose registry holds a fixture launch: its credential's value file, its digest record and its pin.
//
// What is held: the MCP methods (`initialize`, a notification answered by nothing, `ping`, `tools/list`, `tools/call`, -32601);
// tools listed only for the services the kit names (and a hand launch's read tools only); a call answered with the stand-in's
// issue; each refusal word as the tool error's whole text; the launch learned from `CCRC_LAUNCH_ID` for a hand run; and no byte
// of the credential in any MCP frame, the server's stderr or curl's argv. Fixture values only: every credential below is made
// here, at random, and is no real one. Never the live HOME.
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { GATEWAY_TOOLS, HAND_LAUNCH_ID_RE, LAUNCH_CREDENTIAL_HEADER } from '../../shared/gateway.js';
import type { KitEntry } from '../../shared/kit.js';
import { KIT_GATEWAY_LANE } from '../../shared/lane-arm.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { CCRC_API, ghContainedEnv, harnessBin } from './ccdWsHelpers.js';
import { writeClientHome } from './ccrcApiClient.js';
import { loopbackCurlFront } from './containedTools.js';
import { PROXY_TOKEN, SESSION, WS, proxyRig, seedSlot, type ProxyRig } from './linearProxyRig.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const MCP = path.resolve(__dirname, '../../ccd/kit/ccrc-mcp.mjs');
const REAL_CURL = spawnSync('/bin/sh', ['-c', 'command -v curl'], { encoding: 'utf8' }).stdout.trim() || '/usr/bin/curl';
const HAND = 'hand-0123456789ab';
const UUID = `u-${SESSION}`;
const sha = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');
/** A credential as ccd mints one: 32 random bytes, base64url, no padding. Made here; never one a real launch was given. */
const mint = (): string => randomBytes(32).toString('base64url');

const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const LINEAR: KitEntry = { name: 'ccrc-linear', version: 'builtin', builtin: false };
const entriesText = (entries: readonly KitEntry[]): string => entries.map((e) => `${e.name}=${e.version}`).join(',');
const pinLine = (entries: readonly KitEntry[]): string =>
  `v=1 mode=live role=worker digest=${kitDigestOf(entries)} entries=${entriesText(entries)} ccrc=- at=1764633600 record=ok\n`;
const recordLine = (value: string, entries?: readonly KitEntry[]): string =>
  `v=1 digest=${sha(value)} at=1764633600${entries === undefined ? '' : ` entries=${entriesText(entries)}`}\n`;

afterAll(removeTmpFixtures);

// ─── The rig: a listening server, a fixture HOME the client and the tool server run in ───────────────────────────────

interface Rig {
  r: ProxyRig;
  coord: CoordStore;
  home: string;
  reg: string;
  /** Every credential value this rig wrote: none may appear in any frame or log. */
  values: string[];
  /** The fleet launch's value file and record (a fresh value), and its pin. */
  fleet: (entries?: readonly KitEntry[]) => string;
  /** The hand launch's value file and record (a fresh value, the record's entries). */
  hand: (entries?: readonly KitEntry[]) => string;
  valueFile: (launch: string) => string;
}
let rigs: Rig[] = [];
let servers: Mcp[] = [];
afterEach(async () => {
  for (const s of servers) s.kill();
  servers = [];
  for (const g of rigs) { await g.r.close(); g.coord.db.close(); }
  rigs = [];
});

async function rig(o: { live?: boolean } = {}): Promise<Rig> {
  const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-mcp-coord-'), '.ccrc', 'coord.db')));
  if (o.live !== false) coord.setLaneArm(KIT_GATEWAY_LANE, 'live', 1);
  const r = await proxyRig({ over: { coord } });
  await seedSlot(r.ccrcDir, 'a');
  await r.app.listen({ port: 0, host: '127.0.0.1' });
  const port = (r.app.server.address() as AddressInfo).port;
  const home = r.home;
  const reg = path.join(home, '.cc-sessions');
  writeClientHome(home, `http://127.0.0.1:${port}`, PROXY_TOKEN);
  const bin = harnessBin(home);
  // The client at its installed path, the repository's own file. A tmux that names the fixture session for the pane. A curl that
  // logs its argv (never its stdin) and runs the loopback front, which admits only this server's port and `header =` lines.
  fs.symlinkSync(CCRC_API, path.join(bin, 'ccrc-api'));
  fs.writeFileSync(path.join(bin, 'tmux'), `#!/bin/sh\nprintf 'cc-${SESSION}\\n'\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'curl-front'), loopbackCurlFront(REAL_CURL), { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'curl'), `#!/bin/sh\nprintf '%s\\n' "$*" >> "$HOME/curl-argv"\nexec "${path.join(bin, 'curl-front')}" "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(home, 'curl-allow-ports'), `${port}\n`);
  fs.writeFileSync(path.join(reg, `${SESSION}.uuid`), `${UUID}\n`);
  const values: string[] = [];
  const put = (file: string, text: string, mode = 0o600): void => {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, text, { mode });
  };
  const valueFile = (launch: string): string => path.join(reg, 'kit', 'cred', launch);
  const g: Rig = {
    r, coord, home, reg, values, valueFile,
    fleet: (entries = [CCRC, LINEAR]) => {
      const v = mint(); values.push(v);
      put(valueFile(SESSION), v);
      put(path.join(reg, `${SESSION}.launchcred`), recordLine(v));
      put(path.join(reg, `${SESSION}.kitpin`), pinLine(entries));
      return v;
    },
    hand: (entries = [CCRC, LINEAR]) => {
      const v = mint(); values.push(v);
      put(valueFile(HAND), v);
      put(path.join(reg, 'kit', 'run', `${HAND}.launchcred`), recordLine(v, entries));
      return v;
    },
  };
  rigs.push(g);
  return g;
}

// ─── The tool server, as a real process ─────────────────────────────────────────────────────────────────────────

interface Mcp {
  /** One request; its answer. */
  ask: (method: string, params?: unknown) => Promise<Record<string, any>>;
  /** A notification: nothing answers it. */
  notify: (method: string, params?: unknown) => void;
  /** A raw line, as written. */
  raw: (line: string) => void;
  /** Every line it wrote on stdout, and all it wrote on stderr. */
  out: string[];
  err: () => string;
  kill: () => void;
}

function mcp(g: Rig, env: Record<string, string | undefined> = {}): Mcp {
  const base = ghContainedEnv(g.home, { ...process.env, HOME: g.home });
  const full: NodeJS.ProcessEnv = { ...base, TMUX_PANE: '%7' };
  delete full['CCRC_LAUNCH_ID'];
  delete full['CCRC_API_BIN'];
  for (const [k, v] of Object.entries(env)) { if (v === undefined) delete full[k]; else full[k] = v; }
  const child: ChildProcessWithoutNullStreams = spawn(process.execPath, [MCP], { env: full });
  const out: string[] = [];
  let err = '';
  let buf = '';
  let next = 1;
  const waiting = new Map<number | string, (m: Record<string, any>) => void>();
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d: string) => {
    buf += d;
    let n;
    while ((n = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, n); buf = buf.slice(n + 1);
      out.push(line);
      const m = JSON.parse(line) as Record<string, any>;
      const w = waiting.get(m['id']);
      if (w !== undefined) { waiting.delete(m['id']); w(m); }
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d: string) => { err += d; });
  const s: Mcp = {
    ask: (method, params) => new Promise((resolve) => {
      const id = next; next += 1;
      waiting.set(id, resolve);
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) })}\n`);
    }),
    notify: (method, params) => { child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) })}\n`); },
    raw: (line) => { child.stdin.write(line); },
    out, err: () => err,
    kill: () => { child.kill('SIGKILL'); },
  };
  servers.push(s);
  return s;
}

const callTool = async (s: Mcp, name: string, args: Record<string, unknown> = {}): Promise<{ isError: boolean; text: string }> => {
  const m = await s.ask('tools/call', { name, arguments: args });
  const res = m['result'] as { isError: boolean; content: { type: string; text: string }[] };
  expect(res.content).toHaveLength(1);
  expect(res.content[0]!.type).toBe('text');
  return { isError: res.isError, text: res.content[0]!.text };
};
const toolNames = async (s: Mcp): Promise<string[]> =>
  ((await s.ask('tools/list'))['result'] as { tools: { name: string }[] }).tools.map((t) => t.name).sort();

/** No credential value this rig wrote is in any MCP frame, the tool server's stderr or curl's argv; and the server answered. */
function expectNoLeak(g: Rig, s: Mcp): void {
  const argvLog = path.join(g.home, 'curl-argv');
  const argv = fs.existsSync(argvLog) ? fs.readFileSync(argvLog, 'utf8') : '';
  for (const v of g.values) {
    expect(s.out.filter((l) => l.includes(v)), 'a credential is in an MCP frame').toEqual([]);
    expect(s.err().includes(v), 'a credential is on the tool server\'s stderr').toBe(false);
    expect(argv.includes(v), 'a credential is on curl\'s argv').toBe(false);
    // Nor its digest, which only ccd's record holds.
    expect(s.out.some((l) => l.includes(sha(v))), 'a credential\'s digest is in an MCP frame').toBe(false);
  }
  expect(argv.toLowerCase().includes(LAUNCH_CREDENTIAL_HEADER), 'the credential header is on curl\'s argv').toBe(false);
  expect(s.err()).toBe('');
  expect(fs.existsSync(path.join(g.home, 'curl-poison')), 'the loopback front refused a call the client made').toBe(false);
}

// ─── The cases ─────────────────────────────────────────────────────────────────────────────────────────────────

describe('the MCP methods', () => {
  it('initialize echoes the protocol version and names the server ccrc; a notification is answered by nothing; ping; -32601', async () => {
    const g = await rig();
    const s = mcp(g);
    const init = await s.ask('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'fixture', version: '0' } });
    expect(init['result']).toEqual({ protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'ccrc', version: '1' } });
    s.notify('notifications/initialized');
    const ping = await s.ask('ping');
    expect(ping['result']).toEqual({});
    const unknown = await s.ask('resources/list');
    expect(unknown['error']).toEqual({ code: -32601, message: 'method not found' });
    // Four lines for three requests and a notification: the notification drew none.
    expect(s.out).toHaveLength(3);
    s.raw('not json\n');
    const after = await s.ask('ping');
    expect(after['result']).toEqual({});
    expect(s.out.some((l) => JSON.parse(l).error?.code === -32700)).toBe(true);
    expect(s.err()).toBe('');
  });
});

describe('tools/list: only the services the kit names', () => {
  it('a fleet launch whose pin names ccrc-linear lists every Linear tool, with its schema', async () => {
    const g = await rig();
    g.fleet();
    const s = mcp(g);
    const m = await s.ask('tools/list');
    const tools = (m['result'] as { tools: { name: string; description: string; inputSchema: { type: string } }[] }).tools;
    expect(tools.map((t) => t.name).sort()).toEqual(GATEWAY_TOOLS.map((t) => t.name).sort());
    for (const t of tools) {
      expect(t.inputSchema.type).toBe('object');
      expect(typeof t.description).toBe('string');
      expect(t.description.length).toBeGreaterThan(0);
    }
    expectNoLeak(g, s);
  });

  it('a pin that does not name ccrc-linear lists nothing; a missing credential lists nothing', async () => {
    const g = await rig();
    g.fleet([CCRC]);
    const s = mcp(g);
    expect(await toolNames(s)).toEqual([]);
    g.fleet();
    fs.rmSync(g.valueFile(SESSION));
    expect(await toolNames(s)).toEqual([]);
    expectNoLeak(g, s);
  });

  it('a hand launch (CCRC_LAUNCH_ID) lists the read tools only', async () => {
    const g = await rig();
    g.hand();
    const s = mcp(g, { CCRC_LAUNCH_ID: HAND, TMUX_PANE: undefined });
    expect(await toolNames(s)).toEqual(GATEWAY_TOOLS.filter((t) => !t.write).map((t) => t.name).sort());
    expectNoLeak(g, s);
  });
});

describe('tools/call', () => {
  it('a fleet call returns the stand-in\'s issue as the answer\'s JSON, and the call reached Linear once', async () => {
    const g = await rig();
    g.fleet();
    const s = mcp(g);
    await toolNames(s);
    const r = await callTool(s, 'linear_issue', { id: 'AAA-12' });
    expect(r.isError, r.text).toBe(false);
    const answer = JSON.parse(r.text) as Record<string, any>;
    expect(JSON.stringify(answer)).toContain('"identifier":"AAA-12"');
    expect(JSON.stringify(answer)).toContain('A fixture title');
    expect(g.r.calls.map((c) => c.op)).toContain('Issue');
    expectNoLeak(g, s);
  });

  it('a call before any list still reaches the gateway (the service is the name\'s prefix)', async () => {
    const g = await rig();
    g.fleet();
    const s = mcp(g);
    const r = await callTool(s, 'linear_issue', { id: 'AAA-12' });
    expect(r.isError, r.text).toBe(false);
    expectNoLeak(g, s);
  });

  it('a hand launch reads through its own credential', async () => {
    const g = await rig();
    g.hand();
    const s = mcp(g, { CCRC_LAUNCH_ID: HAND, TMUX_PANE: undefined });
    const r = await callTool(s, 'linear_issue', { id: 'AAA-12' });
    expect(r.isError, r.text).toBe(false);
    expect(r.text).toContain('AAA-12');
    expectNoLeak(g, s);
  });
});

describe('each refusal word is the tool error\'s whole text', () => {
  it('launch-credential-missing: no value file, so no header', async () => {
    const g = await rig();
    g.fleet();
    fs.rmSync(g.valueFile(SESSION));
    const s = mcp(g);
    expect(await callTool(s, 'linear_issue', { id: 'AAA-12' })).toEqual({ isError: true, text: 'launch-credential-missing' });
    expect(g.r.calls).toEqual([]);
    expectNoLeak(g, s);
  });

  it('launch-credential-missing: a value file that is not one credential line, or a link, sends no header', async () => {
    const g = await rig();
    g.fleet();
    const s = mcp(g);
    fs.writeFileSync(g.valueFile(SESSION), 'not "a" credential\n');
    expect(await callTool(s, 'linear_issue', { id: 'AAA-12' })).toEqual({ isError: true, text: 'launch-credential-missing' });
    const other = path.join(g.home, 'elsewhere');
    const v = mint(); g.values.push(v);
    fs.writeFileSync(other, v);
    fs.writeFileSync(path.join(g.reg, `${SESSION}.launchcred`), recordLine(v));
    fs.rmSync(g.valueFile(SESSION));
    fs.symlinkSync(other, g.valueFile(SESSION));
    expect(await callTool(s, 'linear_issue', { id: 'AAA-12' })).toEqual({ isError: true, text: 'launch-credential-missing' });
    expect(g.r.calls).toEqual([]);
    expectNoLeak(g, s);
  });

  it('launch-credential-mismatch: a relaunch\'s new record stops the old value', async () => {
    const g = await rig();
    const old = g.fleet();
    const s = mcp(g);
    expect((await callTool(s, 'linear_issue', { id: 'AAA-12' })).isError).toBe(false);
    const v = mint(); g.values.push(v);
    fs.writeFileSync(path.join(g.reg, `${SESSION}.launchcred`), recordLine(v));
    expect(fs.readFileSync(g.valueFile(SESSION), 'utf8')).toBe(old);
    expect(await callTool(s, 'linear_issue', { id: 'AAA-12' })).toEqual({ isError: true, text: 'launch-credential-mismatch' });
    expectNoLeak(g, s);
  });

  it('kit-lacks-service: a pin that does not name ccrc-linear (the call is still sent, so the gateway\'s word answers)', async () => {
    const g = await rig();
    g.fleet([CCRC]);
    const s = mcp(g);
    expect(await toolNames(s)).toEqual([]);
    expect(await callTool(s, 'linear_issue', { id: 'AAA-12' })).toEqual({ isError: true, text: 'kit-lacks-service' });
    expect(g.r.calls).toEqual([]);
    expectNoLeak(g, s);
  });

  it('hand-write-refused: a hand launch asking a write tool, with no Linear call', async () => {
    const g = await rig();
    g.hand();
    const s = mcp(g, { CCRC_LAUNCH_ID: HAND, TMUX_PANE: undefined });
    expect(await callTool(s, 'linear_create', { team: 'AAA', title: 'A fixture title' })).toEqual({ isError: true, text: 'hand-write-refused' });
    expect(await callTool(s, 'linear_comment', { id: 'AAA-12', body: 'x' })).toEqual({ isError: true, text: 'hand-write-refused' });
    expect(g.r.calls).toEqual([]);
    expectNoLeak(g, s);
  });

  it('gateway-shadow: the lane at Shadow answers the word alone, not what live would have done', async () => {
    const g = await rig({ live: false });
    g.fleet();
    const s = mcp(g);
    expect(await callTool(s, 'linear_issue', { id: 'AAA-12' })).toEqual({ isError: true, text: 'gateway-shadow' });
    expect(g.r.calls).toEqual([]);
    expectNoLeak(g, s);
  });

  it('unknown-tool and unknown-service: the gateway\'s own words', async () => {
    const g = await rig();
    g.fleet();
    const s = mcp(g);
    expect(await callTool(s, 'linear_delete', {})).toEqual({ isError: true, text: 'unknown-tool' });
    expect(await callTool(s, 'jira_issue', {})).toEqual({ isError: true, text: 'unknown-service' });
    expectNoLeak(g, s);
  });

  it('bad-launch: a CCRC_LAUNCH_ID that is no hand run\'s id is refused by the client, unsent', async () => {
    const g = await rig();
    g.fleet();
    const s = mcp(g, { CCRC_LAUNCH_ID: SESSION });
    expect(await callTool(s, 'linear_issue', { id: 'AAA-12' })).toEqual({ isError: true, text: 'bad-launch' });
    expect(await toolNames(s)).toEqual([]);
    expect(g.r.calls).toEqual([]);
    expectNoLeak(g, s);
  });

  it('no client at its path: client-missing, and the list is empty', async () => {
    const g = await rig();
    g.fleet();
    const s = mcp(g, { CCRC_API_BIN: path.join(g.home, 'no-such-client') });
    expect(await toolNames(s)).toEqual([]);
    expect((await callTool(s, 'linear_issue', { id: 'AAA-12' })).isError).toBe(true);
    expect(s.err()).toBe('');
  });
});

// ─── Kit W5, Task 10: a passthrough service's MCP result passes through; Linear's answer stays one text block ────────

/** A stub client at `CCRC_API_BIN`: `gateway tools` prints `tools.json` and `gateway call …` prints `call.json`, both from a
 *  fixture directory. It holds no credential and reaches nothing: it stands for the client's answer to the tool server. */
function stubClient(answers: { tools?: unknown; call?: unknown }): Record<string, string> {
  const dir = mkTmp('ccrc-mcp-stub-');
  if (answers.tools !== undefined) fs.writeFileSync(path.join(dir, 'tools.json'), JSON.stringify(answers.tools));
  if (answers.call !== undefined) fs.writeFileSync(path.join(dir, 'call.json'), `${JSON.stringify(answers.call)}\n`);
  const bin = path.join(dir, 'stub-client');
  fs.writeFileSync(bin, `#!/bin/sh\ncase "$2" in\n  tools) cat "${dir}/tools.json" ;;\n  call) cat "${dir}/call.json" ;;\nesac\n`, { mode: 0o755 });
  return { CCRC_API_BIN: bin };
}
const rawCall = async (s: Mcp, name: string): Promise<Record<string, any>> =>
  (await s.ask('tools/call', { name, arguments: {} }))['result'] as Record<string, any>;

describe('a passthrough answer (Kit W5 Task 10)', () => {
  const PT_TOOL = { service: 'atlassian', name: 'atlassian_getIssue', remoteName: 'getIssue', write: false, description: 'Read one issue.', inputSchema: { type: 'object', properties: { key: { type: 'string' } } } };
  const items = [
    { type: 'text', text: 'hello' },
    { type: 'image', data: 'QUJD', mimeType: 'image/png' },
    { type: 'resource', resource: { uri: 'file:///fixture', text: 'body' } },
    { type: 'resource_link', uri: 'https://example.invalid/x', name: 'x' },
  ];

  it('text, image, resource and resource_link items and structuredContent reach the client unchanged', async () => {
    const g = await rig();
    const mcpAnswer = { content: items, isError: false, structuredContent: { key: 'AAA-1', n: 2 } };
    const s = mcp(g, stubClient({ call: { ok: true, mcp: mcpAnswer } }));
    expect(await rawCall(s, 'atlassian_getIssue')).toEqual(mcpAnswer);
  });

  it('an unknown content type and a non-object item are dropped, the rest kept in order; no structuredContent adds none', async () => {
    const g = await rig();
    const dirty = [items[0], { type: 'audio-x', data: 'zz' }, 'loose text', null, [1], items[1], { nope: true }, items[3]];
    const s = mcp(g, stubClient({ call: { ok: true, mcp: { content: dirty, isError: false } } }));
    expect(await rawCall(s, 'atlassian_getIssue')).toEqual({ content: [items[0], items[1], items[3]], isError: false });
  });

  it('isError true passes through as a tool error with its content; an empty list is still an answer', async () => {
    const g = await rig();
    const s = mcp(g, stubClient({ call: { ok: true, mcp: { content: [{ type: 'text', text: 'remote said no' }], isError: true } } }));
    expect(await rawCall(s, 'atlassian_getIssue')).toEqual({ content: [{ type: 'text', text: 'remote said no' }], isError: true });
    const e = mcp(g, stubClient({ call: { ok: true, mcp: { content: [{ type: 'audio-x' }], isError: false } } }));
    expect(await rawCall(e, 'atlassian_getIssue')).toEqual({ content: [], isError: false });
  });

  it('an mcp member whose isError is no boolean, or whose content is no list, is an unreadable answer', async () => {
    const g = await rig();
    for (const mcpBad of [{ content: [], isError: 'no' }, { content: [] }, { content: 'x', isError: false }, 'x']) {
      const s = mcp(g, stubClient({ call: { ok: true, mcp: mcpBad } }));
      expect(await rawCall(s, 'atlassian_getIssue')).toEqual({ content: [{ type: 'text', text: 'unreadable-answer' }], isError: true });
    }
  });

  it('a Linear-shaped ok answer is still one text block of the gateway\'s JSON, byte for byte', async () => {
    const g = await rig();
    const answer = { ok: true, issue: { identifier: 'AAA-1', title: 'A fixture title' } };
    const s = mcp(g, stubClient({ call: answer }));
    await rawCall(s, 'linear_issue');
    expect(s.out.at(-1)).toBe(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(answer) }], isError: false } }));
  });

  it('a refusal is still its word alone', async () => {
    const g = await rig();
    const s = mcp(g, stubClient({ call: { ok: false, error: 'service-sign-in-expired', detail: 'secret detail' } }));
    expect(await rawCall(s, 'atlassian_getIssue')).toEqual({ content: [{ type: 'text', text: 'service-sign-in-expired' }], isError: true });
  });

  it.each(['atlassian_getJiraIssue', 'atlassian_get-page', 'atlassian_get_Page-2'])('%s is listed and callable: the call reaches the client with --service atlassian and the whole name as --tool', async (name) => {
    const g = await rig();
    const stub = stubClient({ tools: { ok: true, tools: [{ ...PT_TOOL, name }] }, call: { ok: true, mcp: { content: [{ type: 'text', text: 'x' }], isError: false } } });
    const logged = path.join(path.dirname(stub['CCRC_API_BIN']!), 'argv.log');
    fs.writeFileSync(stub['CCRC_API_BIN']!, `#!/bin/sh\nprintf '%s\\n' "$*" >> "${logged}"\n${fs.readFileSync(stub['CCRC_API_BIN']!, 'utf8').split('\n').slice(1).join('\n')}`, { mode: 0o755 });
    const s = mcp(g, stub);
    expect(await toolNames(s)).toEqual([name]);
    expect(await rawCall(s, name)).toEqual({ content: [{ type: 'text', text: 'x' }], isError: false });
    expect(fs.readFileSync(logged, 'utf8').trim().split('\n').at(-1)).toBe(`gateway call --service atlassian --tool ${name} --json -`);
  });

  it('the tool list keeps a passthrough tool\'s description and inputSchema', async () => {
    const g = await rig();
    const s = mcp(g, stubClient({ tools: { ok: true, tools: [PT_TOOL] } }));
    const tools = ((await s.ask('tools/list'))['result'] as { tools: unknown[] }).tools;
    expect(tools).toEqual([{ name: 'atlassian_getIssue', description: 'Read one issue.', inputSchema: PT_TOOL.inputSchema }]);
  });
});

// ─── Task 12's key scan: the fleet side holds no copy of the Linear key ───────────────────────────────────────────
//
// The fixture HOME stands for both boxes: the server's Linear slot store (`~/.ccrc/linear/`, the one place the key may be)
// and the fleet side (the registry with its credentials, records and pins, the client's home, its logs). After calls that
// reached Linear with the key, every regular file present in that HOME outside the slot store, every MCP frame and the tool
// server's stderr is searched for the whole fixture key as text. What it does not see (review 4683 A5): a truncated, base64
// or hex copy, a file behind a link, and the client's per-call temp file under TMPDIR, outside the HOME, which its own exit
// trap removes. No Claude Code runs here, so there is no transcript to scan; the rig's run, which has one, holds no Linear
// key anywhere (its client is a stub), so a scan there would be vacuous.

/** Every regular file under `root` (links are not followed), less `skip` and what is under it, whose bytes hold `needle`. */
function holdersOf(root: string, needle: string, skip: string): string[] {
  const bytes = Buffer.from(needle, 'utf8');
  const found: string[] = [];
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (p === skip) continue;
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && fs.readFileSync(p).includes(bytes)) found.push(path.relative(root, p));
    }
  };
  walk(root);
  return found.sort();
}
const slotStore = (g: Rig): string => path.join(g.r.ccrcDir, 'linear');

describe('Task 12: after calls that reached Linear, the fleet side holds no copy of the Linear key', () => {
  it('a fleet call and a hand call: no file of the fixture HOME outside the slot store, no frame and no stderr holds the key', async () => {
    const g = await rig();
    expect(holdersOf(slotStore(g), WS.a.key, ''), 'the slot store holds the key (the scan can see it)').not.toEqual([]);
    g.fleet();
    const fleet = mcp(g);
    expect((await callTool(fleet, 'linear_issue', { id: 'AAA-12' })).isError).toBe(false);
    g.hand();
    const hand = mcp(g, { CCRC_LAUNCH_ID: HAND, TMUX_PANE: undefined });
    expect((await callTool(hand, 'linear_issue', { id: 'AAA-12' })).isError).toBe(false);
    const issueCalls = g.r.calls.filter((c) => c.op === 'Issue');
    expect(issueCalls.length, 'both calls reached the Linear stand-in').toBe(2);
    for (const c of issueCalls) expect(c.authorization.includes(WS.a.key), 'each call reached Linear with the fixture key (review 4683 A4)').toBe(true);
    expect(holdersOf(g.home, WS.a.key, slotStore(g)), 'a fleet-side file holds the Linear key').toEqual([]);
    for (const s of [fleet, hand]) {
      expect(s.out.filter((l) => l.includes(WS.a.key)), 'an MCP frame holds the Linear key').toEqual([]);
      expect(s.err().includes(WS.a.key), 'the tool server\'s stderr holds the Linear key').toBe(false);
    }
  });

  it('control: a copy of the key planted in the registry, beside the client, or under ~/.ccrc outside the slot store, is found', async () => {
    const g = await rig();
    fs.mkdirSync(path.join(g.reg, 'kit', 'run'), { recursive: true });
    fs.writeFileSync(path.join(g.reg, 'kit', 'run', 'planted.log'), `x ${WS.a.key} y\n`);
    fs.writeFileSync(path.join(g.home, 'curl-argv'), `--header ${WS.a.key}\n`);
    fs.writeFileSync(path.join(g.r.ccrcDir, 'planted.log'), `${WS.a.key}\n`);   // review 4683 A3: the skip is the slot store, not ~/.ccrc
    expect(holdersOf(g.home, WS.a.key, slotStore(g))).toEqual(['.cc-sessions/kit/run/planted.log', '.ccrc/planted.log', 'curl-argv']);
  });
});

describe('what the tool server and the client may hold', () => {
  it('ccrc-mcp reads no file: no credential directory, token file or file read in its text; it discards a child\'s stderr', () => {
    const src = fs.readFileSync(MCP, 'utf8');
    const code = src.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*\*)/.test(l)).join('\n');
    for (const bad of ['kit/cred', 'cc-secrets', 'mail.token', 'readFile', 'createReadStream', 'openSync', 'CCRC_ACT_KEY', 'x-ccrc-']) {
      expect(code.includes(bad), `ccrc-mcp's code names ${bad}`).toBe(false);
    }
    expect(code).toMatch(/stdio: \['pipe', 'pipe', 'ignore'\]/);
  });

  it('the client sends the credential in its one header, named as shared/gateway.ts names it, and the hand id by its grammar', () => {
    const src = fs.readFileSync(CCRC_API, 'utf8');
    expect(/^LAUNCH_CREDENTIAL_HEADER='([^']+)'$/m.exec(src)?.[1]).toBe(LAUNCH_CREDENTIAL_HEADER);
    const hand = /^HAND_LAUNCH_RE='([^']+)'$/m.exec(src)?.[1];
    expect(hand).toBeDefined();
    for (const id of [HAND, 'hand-0123456789a', 'hand-0123456789abc', 'hand-0123456789AB', 'xhand-0123456789ab']) {
      expect(new RegExp(hand!).test(id), id).toBe(HAND_LAUNCH_ID_RE.test(id));
    }
    // The value's only sink is one config line on curl's stdin; nothing prints the variable that holds it.
    const lines = src.split('\n').filter((l) => !/^\s*#/.test(l));
    expect(lines.filter((l) => /\$\{?cred\b/.test(l)).map((l) => l.trim())).toEqual([
      `[[ "$cred" =~ $LAUNCH_CRED_RE ]] && cfg+=$'\\n'"header = \\"$LAUNCH_CREDENTIAL_HEADER: $cred\\""`,
    ]);
  });
});
