// Overlord W1 door process A2 (plan w1-door-process.md Task 5 Step 1): each DOOR_TOOLS row's argv, run through the REAL
// ccd/ccrc-api (a stub tmux naming the fixture session, a fixture registry uuid, a fixture server URL and token) against a
// recording curl, reaches the row's route (method and path from ROUTES) with the row's query and body; and the fence's three
// header lines ride curl's stdin config, never its argv. FIXTURE HOME only.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { DOOR_TOOLS } from '../../ccd/door-process.mjs';
import { OVERLORD_DOORS } from '../src/coord/overlordDoors.js';
import { ACT_COUNTER_HEADER, ACT_GENERATION_HEADER, ACT_KEY_HEADER, OP_KEY_HEADER, WITNESS_KEY_HEADER } from '../../shared/continuity-door.js';
import { harnessBin } from './ccdWsHelpers.js';
import { runClient, writeClientHome, type Run } from './ccrcApiClient.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

type Row = { name: string; verb: string; argv: (i: unknown, self: string) => string[]; body?: (i: unknown) => unknown };
const ROWS = DOOR_TOOLS as unknown as Row[];
const ROOT = path.resolve(__dirname, '../..');
const TOKEN = 'z'.repeat(64);
const ID = 'lane-a-project-a';
const UUID = 'u-door-1';
const KEY = 'fedcba9876543210'.repeat(4);
const HASH = 'abcdef0123456789'.repeat(4);
const REAL_CURL = spawnSync('/bin/sh', ['-c', 'command -v curl'], { encoding: 'utf8' }).stdout.trim() || '/usr/bin/curl';
const onPath = (name: string): string => (process.env['PATH'] ?? '').split(':').map((d) => path.join(d, name))
  .find((f) => { try { fs.accessSync(f, fs.constants.X_OK); return true; } catch { return false; } }) ?? name;
const REAL_JQ = onPath('jq');
const REAL_SH = onPath('sh');
/** A recording stub's first lines (review 2756 F4): it marks that it ran in a file of its own, and appends the NAMES, never
 *  the values, of every FENCE_ or CCRC_ACT_ variable it inherited. */
const RECORD = (name: string): string[] => [
  '#!/bin/bash', `: > "$HOME/ran.${name}"`, 'compgen -e | grep -E \'^(FENCE_|CCRC_ACT_|WITNESS_KEY|CCRC_WITNESS_|OP_KEY|CCRC_OP_KEY)\' >> "$HOME/fence.seen" || true',
];

let home: string;
let server: Server;
let seen: { method: string; url: URL; body: string; headers: Record<string, string | string[] | undefined> }[];

beforeEach(async () => {
  home = mkTmp('door-tools-argv-');
  seen = [];
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let body = '';
    req.on('data', (c: Buffer) => { body += c.toString('utf8'); });
    req.on('end', () => {
      seen.push({ method: req.method ?? '', url: new URL(req.url ?? '/', 'http://x'), body, headers: req.headers });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"ok":true}');
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  writeClientHome(home, `http://127.0.0.1:${(server.address() as AddressInfo).port}`, TOKEN);
  const bin = harnessBin(home);
  // The recording tmux, jq and sh (the client's tmux fallback runs `sh -c`) record what fence names they inherited (F5: none).
  fs.writeFileSync(path.join(bin, 'tmux'), [...RECORD('tmux'), `printf 'cc-${ID}\\n'`, ''].join('\n'), { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'jq'), [...RECORD('jq'), `exec '${REAL_JQ}' "$@"`, ''].join('\n'), { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'sh'), [...RECORD('sh'), `exec '${REAL_SH}' "$@"`, ''].join('\n'), { mode: 0o755 });
  fs.mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  fs.writeFileSync(path.join(home, '.cc-sessions', `${ID}.uuid`), `${UUID}\n`);
  // The recording curl: its own command line, then its stdin; the real curl runs on that stdin.
  fs.writeFileSync(path.join(bin, 'curl'), [
    ...RECORD('curl'),
    'if [ -r /proc/$$/cmdline ]; then tr \'\\000\' \'\\n\' < /proc/$$/cmdline > "$HOME/curl.cmdline"; else printf \'%s\\n\' "$0" "$@" > "$HOME/curl.cmdline"; fi',
    'cat > "$HOME/curl.stdin"',
    `exec '${REAL_CURL}' "$@" < "$HOME/curl.stdin"`,
    '',
  ].join('\n'), { mode: 0o755 });
});
afterEach(async () => {
  await new Promise<void>((r) => { server.close(() => r()); });
  removeTmpFixtures();
});

const row = (name: string): Row => ROWS.find((r) => r.name === name)!;
const cmdline = (): string => fs.readFileSync(path.join(home, 'curl.cmdline'), 'utf8');
const stdin = (): string => fs.readFileSync(path.join(home, 'curl.stdin'), 'utf8');

/** Run a row's own argv (and body, if it has one) through the real client, as the door process's child would. */
async function door(name: string, input: unknown, env: Record<string, string | undefined> = {}): Promise<Run> {
  const r = row(name);
  const body = r.body ? JSON.stringify(r.body(input)) : undefined;
  return runClient(home, r.argv(input, ID), body, { TMUX_PANE: '%7', CCRC_API_STATUS: undefined, ...env });
}

/** ccd/ccrc-api's ROUTES row for a verb: its method and path template. */
function route(verb: string): { method: string; tmpl: string } {
  const text = fs.readFileSync(path.join(ROOT, 'ccd/ccrc-api'), 'utf8');
  const m = new RegExp(`^\\s+\\[${verb.replace('.', '\\.')}\\]='([A-Z]+)\\|([^|]+)\\|`, 'm').exec(text);
  expect(m, verb).not.toBeNull();
  return { method: m![1]!, tmpl: m![2]! };
}
const q = (u: URL): Record<string, string> => Object.fromEntries(u.searchParams.entries());
const PAIR = { byId: ID, byUuid: UUID };

/** One request must have arrived, on the row's own route. */
function arrived(verb: string, id: string = ID): (typeof seen)[number] {
  expect(seen).toHaveLength(1);
  const { method, tmpl } = route(verb);
  expect([seen[0]!.method, seen[0]!.url.pathname]).toEqual([method, tmpl.replace('{id}', id)]);
  return seen[0]!;
}

describe('every DOOR_TOOLS row, through the real ccrc-api, reaches its route', () => {
  it('card (no page): GET with page 1, door=1 and the pane\'s pair; no hash', async () => {
    const r = await door('card', {});
    expect(r.status, r.stderr).toBe(0);
    expect(q(arrived('sessions.card').url)).toEqual({ ...PAIR, page: '1', door: '1' });
  });

  it('card (page 2 and a hash): the query carries page, hash and door=1', async () => {
    const r = await door('card', { page: 2, hash: HASH });
    expect(r.status, r.stderr).toBe(0);
    expect(q(arrived('sessions.card').url)).toEqual({ ...PAIR, page: '2', hash: HASH, door: '1' });
  });

  it('probe: GET with the page and door=1', async () => {
    const r = await door('probe', { page: 2 });
    expect(r.status, r.stderr).toBe(0);
    expect(q(arrived('sessions.probe').url)).toEqual({ ...PAIR, page: '2', door: '1' });
  });

  it('probe_answer: POST, the answers on the stdin config, the pane\'s pair appended last', async () => {
    const input = { roundId: 'r-7', answers: [{ id: 'q1', text: 'a "quoted" answer' }] };
    const r = await door('probe_answer', input);
    expect(r.status, r.stderr).toBe(0);
    const s = arrived('probe.answer');
    expect(JSON.parse(s.body)).toEqual({ ...input, ...PAIR });
    expect(Object.keys(JSON.parse(s.body)).slice(-2)).toEqual(['byId', 'byUuid']);
    expect(stdin()).toContain('data-raw = "');
    expect(cmdline()).not.toContain('quoted');
  });

  it('link_team: POST /api/linking/confirm with the project, team and workspace, and the pair (D-8809)', async () => {
    const input = { project: 'project-a', team: 'AAA', workspace: null };
    const r = await door('link_team', input);
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(arrived('linking.confirm').body)).toEqual({ ...input, ...PAIR });
  });

  it('link_team: an input outside its shape is refused before anything runs', () => {
    expect(() => row('link_team').argv({ project: 'project-a', team: 'not a key', workspace: null }, ID)).toThrow('team is a Linear team key');
    expect(() => row('link_team').argv({ project: 'project-a', team: 'AAA' }, ID)).toThrow("workspace is the candidate's workspace id, or null");
  });

  it('note_add: POST to the notes route with the note and the pair', async () => {
    const input = { key: { kind: 'run', id: 12 }, kind: 'thread', waitsOn: 'a review', next: 'merge' };
    const r = await door('note_add', input);
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(arrived('note.add').body)).toEqual({ ...input, ...PAIR });
  });

  it('note_close: POST { revises, closes: true } and the pair', async () => {
    const r = await door('note_close', { revises: 5 });
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(arrived('note.close').body)).toEqual({ revises: 5, closes: true, ...PAIR });
  });

  it('note_list: GET with before, limit and the pair in the query, no body', async () => {
    const r = await door('note_list', { before: 9, limit: 3 });
    expect(r.status, r.stderr).toBe(0);
    const s = arrived('note.list');
    expect(q(s.url)).toEqual({ before: '9', limit: '3', ...PAIR });
    expect(s.body).toBe('');
  });

  it('note_handover: POST to the handover route with the note and the pair', async () => {
    const input = { text: 'where I stand' };
    const r = await door('note_handover', input);
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(arrived('note.handover').body)).toEqual({ ...input, ...PAIR });
  });

  it('timer_set (a run): POST /api/timers with the duration in ms, the note, the run and the pair', async () => {
    const r = await door('timer_set', { after: '90m', note: 'wake me', run: 4 });
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(arrived('timer.set').body)).toEqual({ fromId: ID, fromUuid: UUID, durationMs: 5_400_000, note: 'wake me', runId: 4 });
  });

  it('timer_set (a programme)', async () => {
    const r = await door('timer_set', { after: '2h', note: 'check', programme: 'prog-a' });
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(arrived('timer.set').body)).toEqual({ fromId: ID, fromUuid: UUID, durationMs: 7_200_000, note: 'check', programme: 'prog-a' });
  });

  it('timer_list: GET /api/timers with the pair in the query', async () => {
    const r = await door('timer_list', {});
    expect(r.status, r.stderr).toBe(0);
    expect(q(arrived('timer.list').url)).toEqual(PAIR);
  });

  it('timer_cancel: POST /api/timers/7/cancel with the pair in the body', async () => {
    const r = await door('timer_cancel', { id: 7 });
    expect(r.status, r.stderr).toBe(0);
    const s = arrived('timer.cancel', '7');
    expect(s.url.pathname).toBe('/api/timers/7/cancel');
    expect(JSON.parse(s.body)).toEqual({ fromId: ID, fromUuid: UUID });
  });

  it('inbox: GET /api/overlord/inbox with the pane\'s pair in the query, no body', async () => {
    const r = await door('inbox', {});
    expect(r.status, r.stderr).toBe(0);
    const s = arrived('overlord.inbox');
    expect(q(s.url)).toEqual(PAIR);
    expect(s.body).toBe('');
  });

  it('messages: GET /api/overlord/messages/9 with the pane\'s pair in the query, no body', async () => {
    const r = await door('messages', { id: 9 });
    expect(r.status, r.stderr).toBe(0);
    const s = arrived('overlord.messages', '9');
    expect(q(s.url)).toEqual(PAIR);
    expect(s.body).toBe('');
  });

  it('acknowledge: POST /api/overlord/messages/9/acknowledge with exactly the pane\'s pair as the body', async () => {
    const r = await door('acknowledge', { id: 9 });
    expect(r.status, r.stderr).toBe(0);
    const s = arrived('overlord.acknowledge', '9');
    expect(JSON.parse(s.body)).toEqual(PAIR);
    expect(s.url.search).toBe('');
  });

  it('name_pool_read: GET /api/overlord/name-pool/4 with the pane\'s pair in the query, no body (delegated rulings PR 13)', async () => {
    const r = await door('name_pool_read', { askId: 4 });
    expect(r.status, r.stderr).toBe(0);
    const s = arrived('overlord.name-pool-read', '4');
    expect(q(s.url)).toEqual(PAIR);
    expect(s.body).toBe('');
  });

  it('name_pool: POST /api/overlord/name-pool with the batch, the pane\'s pair appended last', async () => {
    const names = [{ name: 'Skarvane', title: 'the Dread' }];
    const r = await door('name_pool', { askId: 4, character: 'dark-lord', names });
    expect(r.status, r.stderr).toBe(0);
    const s = arrived('overlord.name-pool');
    expect(JSON.parse(s.body)).toEqual({ askId: 4, character: 'dark-lord', names, ...PAIR });
    expect(Object.keys(JSON.parse(s.body) as object).slice(-2)).toEqual(['byId', 'byUuid']);
    expect(s.url.search).toBe('');
  });

  it('name_pool_read and name_pool refuse an input outside their shape before anything runs', () => {
    for (const bad of [undefined, 0, -1, 1.5, '4', null]) {
      expect(() => row('name_pool_read').argv({ askId: bad }, ID), String(bad)).toThrow('askId is an ask id');
      expect(() => row('name_pool').argv({ askId: bad, character: 'orb', names: [] }, ID), String(bad)).toThrow('askId is an ask id');
    }
    for (const c of [undefined, 7, 'Orb', 'orb; rm', '']) {
      expect(() => row('name_pool').argv({ askId: 4, character: c, names: [] }, ID), String(c)).toThrow("character is the ask's character word");
    }
    expect(() => row('name_pool').argv({ askId: 4, character: 'orb', names: 'Skarvane' }, ID)).toThrow('names is a list');
  });

  it('messages and acknowledge refuse an id that is not a positive integer before anything runs', () => {
    for (const n of ['messages', 'acknowledge']) {
      for (const bad of [undefined, 0, -1, 1.5, '7', null]) expect(() => row(n).argv({ id: bad }, ID), `${n} ${String(bad)}`).toThrow('id is a message id');
    }
  });

  it('sequence: GET /api/overlord/sequence with the cursor\'s two keys, then the pane\'s pair, in the query, no body', async () => {
    const r = await door('sequence', { after: 1200, limit: 50 });
    expect(r.status, r.stderr).toBe(0);
    const s = arrived('overlord.sequence');
    expect(q(s.url)).toEqual({ after: '1200', limit: '50', ...PAIR });
    expect(s.body).toBe('');
    seen = [];
    expect((await door('sequence', {})).status).toBe(0);
    expect(q(arrived('overlord.sequence').url)).toEqual(PAIR);
    seen = [];
    expect((await door('sequence', { after: 0 })).status).toBe(0);
    expect(q(arrived('overlord.sequence').url)).toEqual({ after: '0', ...PAIR });
  });

  it('sequence refuses a cursor or limit outside its bounds before anything runs', () => {
    for (const after of [-1, 1.5, '7', null, Number.MAX_SAFE_INTEGER + 1, 1e21]) {
      expect(() => row('sequence').argv({ after }, ID), `after ${String(after)}`).toThrow('after is a non-negative integer');
    }
    for (const limit of [0, -1, 501, 1.5, '5', null]) {
      expect(() => row('sequence').argv({ limit }, ID), `limit ${String(limit)}`).toThrow('limit is an integer from 1 to 500');
    }
    expect(seen).toEqual([]);
  });

  it('board: GET /api/overlord/board with the pane\'s pair in the query, no body', async () => {
    const r = await door('board', {});
    expect(r.status, r.stderr).toBe(0);
    const s = arrived('overlord.board');
    expect(q(s.url)).toEqual(PAIR);
    expect(s.body).toBe('');
  });

  it('history: POST /api/overlord/history with the verb, one target, the flag and the words in the body, the pane\'s pair last', async () => {
    const r = await door('history', { verb: 'search', project: 'project-a', agents: true, args: ['deploy failed', '--since'] });
    expect(r.status, r.stderr).toBe(0);
    const s = arrived('overlord.history');
    expect(JSON.parse(s.body)).toEqual({ verb: 'search', target: { kind: 'project', project: 'project-a' }, agents: true, args: ['deploy failed', '--since'], ...PAIR });
    seen = [];
    expect((await door('history', { verb: 'describe', all: true })).status).toBe(0);
    expect(JSON.parse(arrived('overlord.history').body)).toEqual({ verb: 'describe', target: { kind: 'all' }, agents: false, args: [], ...PAIR });
  });

  it('history refuses a bad verb, no target or two, and an argument that names a head flag, before anything runs', () => {
    const bad: [unknown, RegExp][] = [
      [{ all: true }, /verb is one of/], [{ verb: 'grep', all: true }, /verb is one of/],
      [{ verb: 'search' }, /exactly one target/], [{ verb: 'search', all: true, project: 'project-a' }, /exactly one target/],
      [{ verb: 'search', all: false }, /exactly one target/], [{ verb: 'search', project: '' }, /project is a project name/],
      [{ verb: 'search', all: true, args: ['--agents'] }, /may not be --all/], [{ verb: 'search', all: true, args: ['--project'] }, /may not be --all/],
      [{ verb: 'search', all: true, args: 'x' }, /args is a list of strings/], [{ verb: 'search', all: true, agents: 'yes' }, /agents is true or false/],
    ];
    for (const [input, why] of bad) expect(() => row('history').argv(input, ID), JSON.stringify(input)).toThrow(why);
    expect(seen).toEqual([]);
  });

  it('read: board and history run their own row\'s builder; every other door, fenced ones included, is refused before anything runs (slug history-and-board-reads-attributed-not-proven)', async () => {
    expect(row('read').argv({ door: 'board' }, ID)).toEqual(row('board').argv({}, ID));
    expect(row('read').argv({ door: 'history', args: { verb: 'search', all: true, args: ['x'] } }, ID))
      .toEqual(['overlord', 'history', 'search', '--all', 'x']);
    // Ruling point 6, through the read tool: a reader's call to a fenced row, or to any row not marked, never runs.
    for (const input of [{ door: 'card' }, { door: 'inbox' }, { door: 'messages' }, { door: 'acknowledge' }, { door: 'note_list', args: {} }, { door: 'sequence' }, {}, { door: 5 }]) {
      expect(() => row('read').argv(input, ID), JSON.stringify(input)).toThrow(/not a readable door|door is the name/);
    }
    const r = await door('read', { door: 'board' });
    expect(r.status, r.stderr).toBe(0);
    expect(q(arrived('overlord.board').url)).toEqual(PAIR);
  });

  it('the reader doors (C94): each reaches its route with the pane\'s pair, the documents request in the body with the pair last', async () => {
    expect((await door('docs', { view: 'file', project: 'project-a', section: 'specs', path: 'a.md' })).status).toBe(0);
    const d = arrived('overlord.docs');
    expect(Object.entries(JSON.parse(d.body) as Record<string, string>)).toEqual([['view', 'file'], ['project', 'project-a'], ['section', 'specs'], ['path', 'a.md'], ['byId', ID], ['byUuid', UUID]]);
    seen = [];
    expect((await door('item', { id: 7 })).status).toBe(0);
    const it7 = arrived('overlord.item', '7');
    expect([q(it7.url), it7.body]).toEqual([PAIR, '']);
    seen = [];
    expect((await door('programme_story', { slug: 'prog-a' })).status).toBe(0);
    expect(q(arrived('overlord.story', 'prog-a').url)).toEqual(PAIR);
    seen = [];
    expect((await door('landing', { project: 'project-a', pr: 12 })).status).toBe(0);
    expect(q(arrived('overlord.landing').url)).toEqual({ project: 'project-a', pr: '12', ...PAIR });
    seen = [];
    expect((await door('feed', { program: 'prog-a', limit: 20 })).status).toBe(0);
    expect(q(arrived('overlord.feed').url)).toEqual({ program: 'prog-a', limit: '20', ...PAIR });
    seen = [];
    expect((await door('read', { door: 'landing', args: { project: 'project-a' } })).status).toBe(0);
    expect(q(arrived('overlord.landing').url)).toEqual({ project: 'project-a', ...PAIR });
  });

  it('covers every row of the table', () => {
    const covered = ['card', 'probe', 'probe_answer', 'note_add', 'note_close', 'note_list', 'note_handover', 'timer_set', 'timer_list', 'timer_cancel', 'inbox', 'messages', 'acknowledge', 'sequence', 'board', 'history', 'docs', 'item', 'programme_story', 'landing', 'feed', 'name_pool_read', 'name_pool', 'link_team', 'read'];
    expect(ROWS.map((r) => r.name)).toEqual(covered);
  });
});

/** The fence follows the Overlord's door table (the inbox plan's question 15): a tool whose route has an `OVERLORD_DOORS` row of
 *  the overlord group carries that row's verb class as its `class`, and is fenced exactly when a row for the route is a write.
 *  A route has more than one row when a read can also write (the card's recording page), and then a write among them fences it. */
describe('every tool\'s class and fence follow the Overlord door table', () => {
  type Meta = { name: string; verb: string | null; class: string; fenced: boolean; reader: boolean };
  const META = DOOR_TOOLS as unknown as Meta[];
  const doorsOf = (verb: string) => {
    const { method, tmpl } = route(verb);
    const p = tmpl.replace('{id}', ':id');
    // A door's path parameter is named for its value (the story's `:slug`); the client's template names every one `{id}`.
    return Object.values(OVERLORD_DOORS).filter((d) => d.group === 'overlord' && d.method === method && d.path.replace(/:[A-Za-z]+/g, ':id') === p);
  };

  it('a tool whose route is an Overlord door carries the row\'s verb class and its write as fenced', () => {
    for (const t of META.filter((m) => m.verb !== null)) {
      const doors = doorsOf(t.verb!);
      if (doors.length === 0) continue;
      expect(doors.map((d) => d.verbClass), `${t.name}: class`).toEqual(doors.map(() => t.class));
      expect(t.fenced, `${t.name}: fenced`).toBe(doors.some((d) => d.group === 'overlord' && d.write));
    }
  });

  it('a fenced view tool is allowed exactly when its route has a write door row, and an unfenced one when it has none', () => {
    for (const t of META.filter((m) => m.verb !== null && m.class === 'view')) {
      const writes = doorsOf(t.verb!).some((d) => d.group === 'overlord' && d.write);
      if (t.fenced) expect(writes, `${t.name} is a fenced view tool with no write door row`).toBe(true);
    }
    expect(META.filter((m) => m.class === 'view' && m.fenced).map((m) => m.name).sort()).toEqual(['card', 'inbox', 'messages', 'name_pool_read']);
  });

  it('the three inbox tools exist with their classes, and messages is never a reader', () => {
    const by = (n: string) => META.find((m) => m.name === n)!;
    expect([by('inbox').class, by('inbox').fenced, by('inbox').reader]).toEqual(['view', true, false]);
    expect([by('messages').class, by('messages').fenced, by('messages').reader]).toEqual(['view', true, false]);
    expect([by('acknowledge').class, by('acknowledge').fenced, by('acknowledge').reader]).toEqual(['operate', true, false]);
    expect(META.filter((m) => m.reader).map((m) => m.name)).not.toContain('messages');
  });
});

describe('the fence rides curl\'s stdin config', () => {
  const FENCE = { CCRC_ACT_KEY: KEY, CCRC_ACT_GENERATION: '3', CCRC_ACT_COUNTER: '12' };

  it('a fenced call with all three set puts three header lines on the stdin config and none on the argv', async () => {
    const r = await door('note_close', { revises: 5 }, FENCE);
    expect(r.status, r.stderr).toBe(0);
    const cfg = stdin();
    expect(cfg).toContain(`header = "x-ccrc-act-key: ${KEY}"`);
    expect(cfg).toContain('header = "x-ccrc-act-generation: 3"');
    expect(cfg).toContain('header = "x-ccrc-act-counter: 12"');
    const argv = cmdline();
    expect(argv).not.toContain(KEY);
    expect(argv.toLowerCase()).not.toContain('x-ccrc-act');
    expect(argv).not.toContain(TOKEN);
    // And they reached the server as headers.
    expect([seen[0]!.headers['x-ccrc-act-key'], seen[0]!.headers['x-ccrc-act-generation'], seen[0]!.headers['x-ccrc-act-counter']]).toEqual([KEY, '3', '12']);
  });

  const fenceSeen = (): string => { const f = path.join(home, 'fence.seen'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };
  const ran = (name: string): boolean => fs.existsSync(path.join(home, `ran.${name}`));

  it('no child of the client inherits the fence: tmux, jq and curl see no FENCE_ or CCRC_ACT_ name (review 2735 F5)', async () => {
    const r = await door('timer_set', { after: '90m', note: 'n' }, FENCE);   // timer set builds its body with jq
    expect(r.status, r.stderr).toBe(0);
    expect(stdin()).toContain(`header = "x-ccrc-act-key: ${KEY}"`);   // the fence still rode the config
    expect([ran('tmux'), ran('jq'), ran('curl')], 'each stub ran').toEqual([true, true, true]);
    expect(fenceSeen()).toBe('');
  });

  it('a caller that exported the copies\' own names carries nothing to a child (review 2756 F2)', async () => {
    const r = await door('timer_set', { after: '90m', note: 'n' }, { ...FENCE, FENCE_KEY: '', FENCE_GENERATION: '', FENCE_COUNTER: '' });
    expect(r.status, r.stderr).toBe(0);
    expect(stdin()).toContain(`header = "x-ccrc-act-key: ${KEY}"`);
    expect([ran('tmux'), ran('jq'), ran('curl')], 'each stub ran').toEqual([true, true, true]);
    expect(fenceSeen()).toBe('');
  });

  it('the tmux fallback\'s `sh -c` inherits no fence name either (review 2756 F4)', async () => {
    fs.mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    fs.writeFileSync(path.join(home, '.ccrc', 'tmux-socket'), 'not a socket name!\n');   // so the client's tmux is the fallback
    const r = await door('note_close', { revises: 5 }, { ...FENCE, FENCE_KEY: '' });
    expect(r.status).not.toBe(0);                                                        // no pane identity: refused
    expect(ran('sh'), 'the fallback ran').toBe(true);
    expect(fenceSeen()).toBe('');
  });

  it('the client\'s three header names are shared/continuity-door.ts\'s', () => {
    const text = fs.readFileSync(path.join(ROOT, 'ccd/ccrc-api'), 'utf8');
    const named = (v: string): string | undefined => new RegExp(`^${v}='([^']+)'$`, 'm').exec(text)?.[1];
    expect([named('ACT_KEY_HEADER'), named('ACT_GENERATION_HEADER'), named('ACT_COUNTER_HEADER')])
      .toEqual([ACT_KEY_HEADER, ACT_GENERATION_HEADER, ACT_COUNTER_HEADER]);
  });

  it('an unfenced environment adds none', async () => {
    const r = await door('note_close', { revises: 5 });
    expect(r.status, r.stderr).toBe(0);
    expect(stdin().toLowerCase()).not.toContain('x-ccrc-act');
    expect(seen[0]!.headers['x-ccrc-act-key']).toBeUndefined();
  });

  it.each([
    ['a key of 63 hex digits', { CCRC_ACT_KEY: KEY.slice(1) }],
    ['an uppercase key', { CCRC_ACT_KEY: KEY.toUpperCase() }],
    ['a key with a non-hex digit', { CCRC_ACT_KEY: `${KEY.slice(1)}g` }],
    ['a zero generation', { CCRC_ACT_GENERATION: '0' }],
    ['a non-numeric generation', { CCRC_ACT_GENERATION: 'abc' }],
    ['an empty generation', { CCRC_ACT_GENERATION: '' }],
    ['a counter with a leading zero', { CCRC_ACT_COUNTER: '012' }],
    ['a negative counter', { CCRC_ACT_COUNTER: '-1' }],
    ['an empty counter', { CCRC_ACT_COUNTER: '' }],
  ])('%s adds none of the three headers', async (_w, bad) => {
    const r = await door('note_close', { revises: 5 }, { ...FENCE, ...bad });
    expect(r.status, r.stderr).toBe(0);
    expect(stdin().toLowerCase()).not.toContain('x-ccrc-act');
    expect(cmdline().toLowerCase()).not.toContain('x-ccrc-act');
    expect([seen[0]!.headers['x-ccrc-act-key'], seen[0]!.headers['x-ccrc-act-generation'], seen[0]!.headers['x-ccrc-act-counter']]).toEqual([undefined, undefined, undefined]);
  });
});

describe('the witness key rides curl\'s stdin config too (Overlord W1 door process B1; plan question 6)', () => {
  const WIT = '0123456789abcdef'.repeat(4);
  const FENCE = { CCRC_ACT_KEY: KEY, CCRC_ACT_GENERATION: '3', CCRC_ACT_COUNTER: '12' };
  const fenceSeen = (): string => { const f = path.join(home, 'fence.seen'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };

  it('64 lowercase hex adds one header line on the stdin config, never the argv, and it reaches the server', async () => {
    const r = await door('note_close', { revises: 5 }, { ...FENCE, CCRC_WITNESS_KEY: WIT });
    expect(r.status, r.stderr).toBe(0);
    expect(stdin()).toContain(`header = "${WITNESS_KEY_HEADER}: ${WIT}"`);
    expect(cmdline()).not.toContain(WIT);
    expect(cmdline().toLowerCase()).not.toContain('witness');
    expect(seen[0]!.headers[WITNESS_KEY_HEADER]).toBe(WIT);
  });

  it('the header stands alone: it does not need the fence, and the fence does not need it', async () => {
    const a = await door('timer_list', {}, { CCRC_WITNESS_KEY: WIT });
    expect(a.status, a.stderr).toBe(0);
    expect(seen[0]!.headers[WITNESS_KEY_HEADER]).toBe(WIT);
    expect(seen[0]!.headers[ACT_KEY_HEADER]).toBeUndefined();
    seen.length = 0;
    const b = await door('note_close', { revises: 5 }, FENCE);
    expect(b.status, b.stderr).toBe(0);
    expect(seen[0]!.headers[WITNESS_KEY_HEADER]).toBeUndefined();
    expect(stdin().toLowerCase()).not.toContain('witness');
  });

  it.each([
    ['63 hex digits', WIT.slice(1)], ['65 hex digits', `${WIT}0`], ['uppercase', WIT.toUpperCase()], ['a non-hex digit', `${WIT.slice(1)}g`],
    ['empty', ''], ['a quote and a header line', `${WIT}"\nx-evil: 1`], ['spaces', ` ${WIT} `],
  ])('%s adds none', async (_w, bad) => {
    const r = await door('note_close', { revises: 5 }, { ...FENCE, CCRC_WITNESS_KEY: bad });
    expect(r.status, r.stderr).toBe(0);
    expect(stdin().toLowerCase()).not.toContain('witness');
    expect(stdin().toLowerCase()).not.toContain('x-evil');
    expect(cmdline().toLowerCase()).not.toContain('witness');
    expect(seen[0]!.headers[WITNESS_KEY_HEADER]).toBeUndefined();
  });

  it('no child of the client inherits it: tmux, jq and curl see no WITNESS_KEY name', async () => {
    const r = await door('timer_set', { after: '90m', note: 'n' }, { ...FENCE, CCRC_WITNESS_KEY: WIT });
    expect(r.status, r.stderr).toBe(0);
    expect(stdin()).toContain(`${WITNESS_KEY_HEADER}: ${WIT}`);
    for (const n of ['tmux', 'jq', 'curl']) expect(fs.existsSync(path.join(home, `ran.${n}`)), n).toBe(true);
    // The recording stubs list the NAMES of every inherited FENCE_/CCRC_ACT_ variable; this one asks for the witness names the same way.
    expect(fenceSeen()).toBe('');
  });

  it('the client\'s header name is shared/continuity-door.ts\'s', () => {
    const text = fs.readFileSync(path.join(ROOT, 'ccd/ccrc-api'), 'utf8');
    expect(new RegExp("^WITNESS_KEY_HEADER='([^']+)'$", 'm').exec(text)?.[1]).toBe(WITNESS_KEY_HEADER);
  });
});

describe('the operation key rides curl\'s stdin config on a write only (Overlord W2, act rows A)', () => {
  const OPK = '0123456789abcdef0123456789abcdef';
  const FENCE = { CCRC_ACT_KEY: KEY, CCRC_ACT_GENERATION: '3', CCRC_ACT_COUNTER: '12' };
  const fenceSeen = (): string => { const f = path.join(home, 'fence.seen'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };

  it('32 lowercase hex on a write verb adds one header line on the stdin config, never the argv, and it reaches the server', async () => {
    const r = await door('note_close', { revises: 5 }, { ...FENCE, CCRC_OP_KEY: OPK });
    expect(r.status, r.stderr).toBe(0);
    expect(stdin()).toContain(`header = "${OP_KEY_HEADER}: ${OPK}"`);
    expect(cmdline()).not.toContain(OPK);
    expect(cmdline().toLowerCase()).not.toContain('op-key');
    expect(seen[0]!.method).toBe('POST');
    expect(seen[0]!.headers[OP_KEY_HEADER]).toBe(OPK);
  });

  it('acknowledge, a POST on the Overlord\'s own route, carries it too', async () => {
    const r = await door('acknowledge', { id: 4 }, { ...FENCE, CCRC_OP_KEY: OPK });
    expect(r.status, r.stderr).toBe(0);
    expect(seen[0]!.method).toBe('POST');
    expect(seen[0]!.headers[OP_KEY_HEADER]).toBe(OPK);
  });

  it.each([['note_list', {}], ['inbox', {}], ['timer_list', {}]])('a read verb (%s, a GET) with the variable set sends no header', async (name, input) => {
    const r = await door(name, input, { CCRC_OP_KEY: OPK });
    expect(r.status, r.stderr).toBe(0);
    expect(seen[0]!.method).toBe('GET');
    expect(stdin().toLowerCase()).not.toContain('op-key');
    expect(cmdline()).not.toContain(OPK);
    expect(seen[0]!.headers[OP_KEY_HEADER]).toBeUndefined();
  });

  it.each([
    ['31 hex digits', OPK.slice(1)], ['33 hex digits', `${OPK}0`], ['64 hex digits', OPK + OPK], ['uppercase', OPK.toUpperCase()],
    ['a non-hex digit', `${OPK.slice(1)}g`], ['empty', ''], ['a quote and a header line', `${OPK}"\nx-evil: 1`], ['spaces', ` ${OPK} `],
  ])('%s adds none', async (_w, bad) => {
    const r = await door('note_close', { revises: 5 }, { ...FENCE, CCRC_OP_KEY: bad });
    expect(r.status, r.stderr).toBe(0);
    expect(stdin().toLowerCase()).not.toContain('op-key');
    expect(stdin().toLowerCase()).not.toContain('x-evil');
    expect(cmdline().toLowerCase()).not.toContain('op-key');
    expect(seen[0]!.headers[OP_KEY_HEADER]).toBeUndefined();
  });

  it('it stands alone: no fence needed, and a call without it sends none', async () => {
    const a = await door('timer_cancel', { id: 3 }, { CCRC_OP_KEY: OPK });
    expect(a.status, a.stderr).toBe(0);
    expect(seen[0]!.headers[OP_KEY_HEADER]).toBe(OPK);
    expect(seen[0]!.headers[ACT_KEY_HEADER]).toBeUndefined();
    seen.length = 0;
    const b = await door('timer_cancel', { id: 3 }, FENCE);
    expect(b.status, b.stderr).toBe(0);
    expect(seen[0]!.headers[OP_KEY_HEADER]).toBeUndefined();
  });

  it('no child of the client inherits it: tmux, jq and curl see no OP_KEY name', async () => {
    const r = await door('timer_set', { after: '90m', note: 'n' }, { ...FENCE, CCRC_OP_KEY: OPK });
    expect(r.status, r.stderr).toBe(0);
    expect(stdin()).toContain(`${OP_KEY_HEADER}: ${OPK}`);
    for (const n of ['tmux', 'jq', 'curl']) expect(fs.existsSync(path.join(home, `ran.${n}`)), n).toBe(true);
    expect(fenceSeen()).toBe('');
  });

  it('the client\'s header name is shared/continuity-door.ts\'s', () => {
    const text = fs.readFileSync(path.join(ROOT, 'ccd/ccrc-api'), 'utf8');
    expect(new RegExp("^OP_KEY_HEADER='([^']+)'$", 'm').exec(text)?.[1]).toBe(OP_KEY_HEADER);
  });
});
