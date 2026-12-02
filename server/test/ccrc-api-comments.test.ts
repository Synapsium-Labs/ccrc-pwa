// The coordinator's comment verbs (spec 2026-11-30-docs-section-comments-design.md §7; plan SC3.5): `ccrc-api comments list
// <programme>`, `comments read <id>` and `comments answer <id> --json -`, three rows of `ccd/ccrc-api`'s closed table. The pane's
// pair rides the list's query and is appended LAST to the read's and the answer's bodies (the `calls.record` rule: a body naming
// either is refused, unsent); `comments read` prints the envelope AS SERVED, plain text, not the JSON answer. FIXTURE HOMEs only:
// the client runs in `mkTmp` homes with the contained PATH `ccrcApiClient.ts` builds, against a loopback server this file starts
// and a fake tmux. Fixtures: `programme-a`, `lane-a` only.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { harnessBin } from './ccdWsHelpers.js';
import { runClient, writeClientHome, type Run } from './ccrcApiClient.js';
import { mkTmp } from './tmpHelpers.js';

const TOKEN = 'c'.repeat(64);
const PANE_ID = 'lane-a-one';
const PANE_UUID = 'u-comments-1';
const ENVELOPE = '````ccrc-doc-comment\ncomment: 17\nprogramme: programme-a\n--\nheading: The ``` binding\ncomment:\nPlease look.\n````';

type Seen = { method: string; url: string; body: string };
let home: string;
let tmp: string;
let server: Server;
let seen: Seen[];
let answer: (req: Seen) => { code: number; body: string };

beforeEach(async () => {
  home = mkTmp('ccrc-api-comments-home-');
  tmp = mkTmp('ccrc-api-comments-tmp-');
  seen = [];
  answer = () => ({ code: 200, body: '{"ok":true}' });
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const s: Seen = { method: req.method ?? '', url: req.url ?? '', body };
      seen.push(s);
      const a = answer(s);
      res.writeHead(a.code, { 'content-type': 'application/json' });
      res.end(a.body);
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

const run = (args: string[], stdin?: string): Promise<Run> =>
  runClient(home, args, stdin, { TMPDIR: tmp, CCRC_API_STATUS: undefined, TMUX_PANE: '%7' });

describe('comments list: the programme\'s open comments, the pane\'s pair in the query', () => {
  it('sends GET /api/programmes/<slug>/doc-comments with byId and byUuid, and prints the JSON answer', async () => {
    answer = () => ({ code: 200, body: '{"ok":true,"programme":"programme-a","comments":[]}' });
    const r = await run(['comments', 'list', 'programme-a']);
    expect(r.status, r.stderr).toBe(0);
    expect(seen).toEqual([{ method: 'GET', url: `/api/programmes/programme-a/doc-comments?byId=${PANE_ID}&byUuid=${PANE_UUID}`, body: '' }]);
    expect(r.stdout).toBe('{"ok":true,"programme":"programme-a","comments":[]}\n');
  });

  it('a caller cannot name the pair: --byId is unknown-query, and nothing is sent', async () => {
    const r = await run(['comments', 'list', 'programme-a', '--byId', 'lane-a-two']);
    expect(r.status).toBe(2);
    expect(r.stdout).toContain('unknown-query');
    expect(seen).toEqual([]);
  });
});

describe('comments read: the envelope as served, the pane\'s pair appended', () => {
  it('posts {byId, byUuid} to /api/doc-comments/<id>/read and prints the envelope as served, not the JSON', async () => {
    answer = () => ({ code: 200, body: JSON.stringify({ ok: true, comment: { id: 17 }, envelope: ENVELOPE }) });
    const r = await run(['comments', 'read', '17']);
    expect(r.status, r.stderr).toBe(0);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.method).toBe('POST');
    expect(seen[0]!.url).toBe('/api/doc-comments/17/read');
    expect(JSON.parse(seen[0]!.body)).toEqual({ byId: PANE_ID, byUuid: PANE_UUID });
    expect(r.stdout).toBe(`${ENVELOPE}\n`);
  });

  it('a refusal is printed as the JSON answer it is', async () => {
    const refusal = '{"ok":false,"error":"comment-not-yours","detail":"no comment of a programme you lead has this id"}';
    answer = () => ({ code: 404, body: refusal });
    const r = await run(['comments', 'read', '17']);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(`${refusal}\n`);
  });

  it('takes no body, and an id that is not a positive number is refused, unsent', async () => {
    expect((await run(['comments', 'read', '17', '--json', '-'], '{"byId":"x"}')).stdout).toContain('bad-body');
    expect((await run(['comments', 'read', 'x17'])).stdout).toContain('bad-id');
    expect((await run(['comments', 'read', '0'])).stdout).toContain('bad-id');
    expect(seen).toEqual([]);
  });

  it('without jq on PATH: no-jq, and nothing is sent (review 4591 F11d)', async () => {
    // Only bash beside the harness's own bin: the read builds its body and prints the envelope with jq, so it refuses unsent.
    const bin = mkTmp('ccrc-api-comments-bin-');
    const bash = spawnSync('/bin/sh', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim();
    fs.symlinkSync(bash, path.join(bin, 'bash'));
    const r = await runClient(home, ['comments', 'read', '17'], undefined,
      { TMPDIR: tmp, CCRC_API_STATUS: undefined, TMUX_PANE: '%7', PATH: `${harnessBin(home)}:${bin}` });
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout)).toMatchObject({ ok: false, error: 'no-jq' });
    expect(seen).toEqual([]);
  });
});

describe('comments answer --json -: the caller\'s text, the pane\'s pair appended last', () => {
  it('sends byId, byUuid and the text, the pair after the text', async () => {
    answer = () => ({ code: 200, body: '{"ok":true,"id":17,"programme":"programme-a","answeredAt":1,"replay":false}' });
    const r = await run(['comments', 'answer', '17', '--json', '-'], '{"text":"It means the session that leads."}');
    expect(r.status, r.stderr).toBe(0);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.url).toBe('/api/doc-comments/17/answer');
    const sent = seen[0]!.body;
    expect(JSON.parse(sent)).toEqual({ text: 'It means the session that leads.', byId: PANE_ID, byUuid: PANE_UUID });
    expect(sent.indexOf('"text"')).toBeLessThan(sent.indexOf('"byId"'));
    expect(sent.indexOf('"byId"')).toBeLessThan(sent.indexOf('"byUuid"'));
  });

  it('a body that names byId or byUuid, and a bodyless call, are refused, unsent', async () => {
    expect((await run(['comments', 'answer', '17', '--json', '-'], '{"text":"x","byId":"lane-a-two"}')).stdout).toContain('bad-body');
    expect((await run(['comments', 'answer', '17', '--json', '-'], '{"text":"x","byUuid":"u-2"}')).stdout).toContain('bad-body');
    expect((await run(['comments', 'answer', '17'])).stdout).toContain('no-body');
    expect(seen).toEqual([]);
  });
});
