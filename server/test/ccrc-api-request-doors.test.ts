// Overlord W2, the coordinator's request doors (plan `w2-coordinator-doors.md` Task 5, RD2): `ccrc-api request ack|decline|
// blocked|failed <id> --json -`. Each posts to `/api/requests/<id>/<door>` with the box token; the answer is attributed to the
// pane, so a body that names `byId` or `byUuid` is refused unsent and the client appends both LAST (the `calls.record` rule). On a
// CURRENT cap file that omits `overlord-route-v1` every verb answers `capability-missing`, naming the word in `detail`, and sends
// nothing; an absent, stale or torn file sends, as every gate in the client does. A stub server records each request; FIXTURE
// HOMEs only, the client runs with the contained PATH `ccrcApiClient.ts` builds.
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
const PANE_UUID = 'u-request-1';
const WORD = 'overlord-route-v1';
const DOORS = ['ack', 'decline', 'blocked', 'failed'] as const;
const CAPABILITY_MISSING = {
  ok: false, error: 'capability-missing',
  detail: 'the server this box talks to has not opened the request doors yet (it does not advertise overlord-route-v1); nothing was sent',
};

let home: string;
let tmp: string;
let server: Server;
let seen: { method: string; path: string; token: string | undefined; body: string }[];

beforeEach(async () => {
  home = mkTmp('ccrc-api-request-home-');
  tmp = mkTmp('ccrc-api-request-tmp-');
  seen = [];
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const token = req.headers['x-ccrc-mail-token'];
      seen.push({ method: req.method ?? '', path: new URL(req.url ?? '/', 'http://x').pathname, token: typeof token === 'string' ? token : undefined, body });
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

const run = (door: string, id: string, body: string | undefined): Promise<Run> =>
  runClient(home, body === undefined ? ['request', door, id] : ['request', door, id, '--json', '-'], body,
    { TMPDIR: tmp, TMUX_PANE: '%7', CCRC_API_STATUS: undefined });
const capFile = (): string => path.join(home, '.ccrc', SERVER_CAPS_FILE);
const nowS = (): number => Math.floor(Date.now() / 1000);
const writeCaps = (words: readonly string[], at = nowS()): void => { fs.writeFileSync(capFile(), renderServerCaps(words, at)); };
const answer = (r: Run): { status: number; error: string } =>
  ({ status: r.status, error: (JSON.parse(r.stdout) as { error?: string }).error ?? '' });

describe('ccrc-api request <door> <id>', () => {
  it.each(DOORS)('request %s posts to its door with the token and the pane\'s pair appended last', async (door) => {
    const r = await run(door, '7', '{"note":"n"}');
    expect(r.status, r.stderr).toBe(0);
    expect(seen.map((s) => [s.method, s.path, s.token])).toEqual([['POST', `/api/requests/7/${door}`, TOKEN]]);
    expect(JSON.parse(seen[0]!.body)).toEqual({ note: 'n', byId: PANE_ID, byUuid: PANE_UUID });
    expect(seen[0]!.body.endsWith(`"byId":"${PANE_ID}","byUuid":"${PANE_UUID}"}`)).toBe(true);
  });

  it.each(DOORS)('request %s refuses a body that names byId or byUuid, and a missing body, unsent', async (door) => {
    for (const body of ['{"byId":"lane-b-project-a"}', '{ "byUuid" : "x" }', '{"note":"n","byId":"z"}']) {
      expect(answer(await run(door, '7', body)), body).toEqual({ status: 2, error: 'bad-body' });
    }
    expect(answer(await run(door, '7', undefined))).toEqual({ status: 2, error: 'no-body' });
    expect(seen).toEqual([]);
  });

  it('a body that is not a JSON object is refused unsent', async () => {
    const r = await run('ack', '7', '[1]');
    expect(r.status).toBe(2);
    expect(seen).toEqual([]);
  });
});

describe('the gate: a current cap file without overlord-route-v1 refuses locally; an absent, stale or torn one sends', () => {
  it('a current file without the word answers capability-missing, naming it in detail, and sends nothing', async () => {
    for (const words of [SERVER_CAPS.filter((w) => (w as string) !== WORD), []]) {
      writeCaps(words);
      for (const door of DOORS) {
        const r = await run(door, '7', '{"note":"n"}');
        expect({ status: r.status, body: JSON.parse(r.stdout) as unknown }, door).toEqual({ status: 2, body: CAPABILITY_MISSING });
      }
    }
    expect(CAPABILITY_MISSING.detail).toContain(WORD);
    expect(seen).toEqual([]);
  });

  it('a current file with the word sends', async () => {
    writeCaps([...SERVER_CAPS, WORD]);
    for (const door of DOORS) expect((await run(door, '7', '{"note":"n"}')).status, door).toBe(0);
    expect(seen.map((s) => s.path)).toEqual(DOORS.map((d) => `/api/requests/7/${d}`));
  });

  it('an absent file, a stale one (181 s) and a torn one send the request', async () => {
    fs.rmSync(capFile(), { force: true });
    expect((await run('ack', '7', '{"note":"n"}')).status).toBe(0);
    writeCaps([], nowS() - 181);
    expect((await run('decline', '7', '{"note":"n"}')).status).toBe(0);
    fs.writeFileSync(capFile(), 'at 1\n');
    expect((await run('failed', '7', '{"note":"n"}')).status).toBe(0);
    expect(seen.map((s) => s.path)).toEqual(['/api/requests/7/ack', '/api/requests/7/decline', '/api/requests/7/failed']);
  });

  it('the server does not advertise the word yet: the doors open with overlord-route-v1', () => {
    expect(SERVER_CAPS as readonly string[]).not.toContain(WORD);
  });
});

describe('the token rides curl\'s stdin, never a stream', () => {
  it('the token appears on neither stream of a send or a refusal', async () => {
    const outs = [await run('ack', '7', '{"note":"n"}')];
    writeCaps([]);
    outs.push(await run('blocked', '7', '{"note":"n"}'));
    for (const r of outs) expect(r.stdout + r.stderr).not.toContain(TOKEN);
  });
});
