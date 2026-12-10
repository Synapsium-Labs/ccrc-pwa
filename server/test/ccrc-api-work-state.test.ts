// Collaboration section 3, Task 7: `ccrc-api work-state set|show`, two rows of the closed table. A work state is attributed to
// this pane: `set` carries the pane's pair spliced LAST into the body (a body that names either is refused, unsent; a bodyless one
// too), `show` carries it in the query, and `show --hook` adds `form=hook`. Both rows are refused `capability-missing`, unsent,
// when a CURRENT cap file omits `work-state-v1`. The client has no child handling, so the cases run once. A stub server records
// each request; FIXTURE HOMEs only, the client runs with the contained PATH `ccrcApiClient.ts` builds.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { renderServerCaps, SERVER_CAPS, SERVER_CAPS_FILE } from '../../shared/api.js';
import { harnessBin } from './ccdWsHelpers.js';
import { runClient, writeClientHome, type Run } from './ccrcApiClient.js';
import { mkTmp } from './tmpHelpers.js';

const TOKEN = 'k'.repeat(64);
const PANE_ID = 'lane-a-project-a';
const PANE_UUID = 'u-ws-1';
const WORD = 'work-state-v1';

let home: string;
let tmp: string;
let server: Server;
let seen: { method: string; url: URL; body: string }[];

beforeEach(async () => {
  home = mkTmp('ccrc-api-ws-home-');
  tmp = mkTmp('ccrc-api-ws-tmp-');
  seen = [];
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let body = '';
    req.on('data', (c: Buffer) => { body += c.toString('utf8'); });
    req.on('end', () => {
      seen.push({ method: req.method ?? '', url: new URL(req.url ?? '/', 'http://x'), body });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  writeClientHome(home, `http://127.0.0.1:${(server.address() as AddressInfo).port}`, TOKEN);
  fs.writeFileSync(path.join(harnessBin(home), 'tmux'), `#!/bin/sh\nprintf 'cc-${PANE_ID}\\n'\n`, { mode: 0o755 });
  fs.mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  fs.writeFileSync(path.join(home, '.cc-sessions', `${PANE_ID}.uuid`), `${PANE_UUID}\n`);
});

afterEach(async () => {
  await new Promise<void>((r) => { server.close(() => r()); });
});

const run = (args: string[], input?: string): Promise<Run> =>
  runClient(home, ['work-state', ...args], input, { TMPDIR: tmp, TMUX_PANE: '%7', CCRC_API_STATUS: undefined });
const capFile = (): string => path.join(home, '.ccrc', SERVER_CAPS_FILE);
const nowS = (): number => Math.floor(Date.now() / 1000);
const writeCaps = (words: readonly string[], at = nowS()): void => { fs.writeFileSync(capFile(), renderServerCaps(words, at)); };
const errOf = (r: Run): [number, string] => [r.status, (JSON.parse(r.stdout) as { error: string }).error];

describe('ccrc-api work-state set: the pane\'s pair, never typed', () => {
  it('splices byId and byUuid into the body, last, on the pane\'s own route', async () => {
    const body = '{"goal":"g","phase":"p"}';
    const r = await run(['set', '--json', '-'], body);
    expect(r.status, r.stderr).toBe(0);
    expect(seen.map((s) => [s.method, s.url.pathname])).toEqual([['POST', `/api/sessions/${PANE_ID}/work-state`]]);
    expect(JSON.parse(seen[0]!.body)).toEqual({ goal: 'g', phase: 'p', byId: PANE_ID, byUuid: PANE_UUID });
    expect(seen[0]!.body.endsWith(`,"byId":"${PANE_ID}","byUuid":"${PANE_UUID}"}`)).toBe(true);
  });

  it('the pane\'s pair outranks a spelling of byId the textual test misses (a parser keeps the later key)', async () => {
    const r = await run(['set', '--json', '-'], '{"by\\u0049d":"lane-b-project-a","by\\u0055uid":"u-other","goal":"g"}');
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(seen[0]!.body)).toMatchObject({ byId: PANE_ID, byUuid: PANE_UUID, goal: 'g' });
  });

  it('refuses a body that names byId or byUuid; nothing is sent', async () => {
    for (const body of ['{"byId":"lane-b-project-a","goal":"g"}', '{ "byUuid" : "x" }']) {
      expect(errOf(await run(['set', '--json', '-'], body)), body).toEqual([2, 'bad-body']);
    }
    expect(seen).toEqual([]);
  });

  it('refuses a bodyless call (no-body); nothing is sent', async () => {
    expect(errOf(await run(['set']))).toEqual([2, 'no-body']);
    expect(seen).toEqual([]);
  });
});

describe('ccrc-api work-state show', () => {
  it('reads the pane\'s route with the pair in the query and no body', async () => {
    const r = await run(['show']);
    expect(r.status, r.stderr).toBe(0);
    expect((await run(['show', PANE_ID])).status, 'a typed id is not taken').toBe(2);
    expect(seen.map((s) => [s.method, s.url.pathname, s.url.searchParams.get('byId'), s.url.searchParams.get('byUuid'), s.url.searchParams.get('form'), s.body]))
      .toEqual([['GET', `/api/sessions/${PANE_ID}/work-state`, PANE_ID, PANE_UUID, null, '']]);
  });

  it('--hook asks form=hook (the hook passes no id: the pane\'s own is derived)', async () => {
    const r = await run(['show', '--hook']);
    expect(r.status, r.stderr).toBe(0);
    expect(seen.map((s) => [s.url.pathname, s.url.searchParams.get('form'), s.url.searchParams.get('byId')]))
      .toEqual([[`/api/sessions/${PANE_ID}/work-state`, 'hook', PANE_ID]]);
  });

  it('a query naming byId is refused; nothing is sent', async () => {
    expect(errOf(await run(['show', '--byId', 'lane-b-project-a']))).toEqual([2, 'unknown-query']);
    expect(seen).toEqual([]);
  });
});

describe('the gate: a current cap file without work-state-v1 refuses locally; an absent or stale one sends', () => {
  const VERBS: [string[], string | undefined][] = [[['set', '--json', '-'], '{"goal":"g"}'], [['show'], undefined], [['show', '--hook'], undefined]];

  it('a current file without the word answers capability-missing and sends nothing', async () => {
    for (const words of [SERVER_CAPS.filter((w) => w !== WORD), []]) {
      writeCaps(words);
      for (const [args, input] of VERBS) expect(errOf(await run(args, input)), args.join(' ')).toEqual([2, 'capability-missing']);
    }
    expect(seen).toEqual([]);
  });

  it('a current file with the word sends; an absent, a stale and a torn one send too', async () => {
    writeCaps([...SERVER_CAPS.filter((w) => w !== WORD), WORD]);
    for (const [args, input] of VERBS) expect((await run(args, input)).status, args.join(' ')).toBe(0);
    fs.rmSync(capFile(), { force: true });
    expect((await run(['show'])).status).toBe(0);
    writeCaps([], nowS() - 181);
    expect((await run(['show'])).status).toBe(0);
    fs.writeFileSync(capFile(), 'at 1\n');
    expect((await run(['show'])).status).toBe(0);
    expect(seen).toHaveLength(6);
  });
});
