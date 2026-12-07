// Effortless install wave 10, task 1: the first-run reader (L3), `GET /api/setup` (L4) on the real server over a fixture
// HOME, armed and dark, and the census that the route has no box-token lane.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { projectCountOf, readFirstRunFacts, type FirstRunPorts } from '../src/setup/firstRunRead.js';
import { hashLine, type ScryptParams } from '../src/auth/secret.js';
import { EXEMPT, exemptKey } from '../src/auth/gate.js';
import { testDeps } from './helpers.js';
import { recorder } from './idGateFixture.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import type { MeasuredRead } from '../src/io.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { anyStart } from '../src/continuity/continuityStore.js';
import type { FleetWatcher } from '../src/watch.js';

let app: FastifyInstance | undefined;
afterEach(async () => {
  if (app) await app.close();
  app = undefined;
  removeTmpFixtures();
});

const ports = (readSetup: () => Promise<MeasuredRead>, over: Partial<FirstRunPorts> = {}): FirstRunPorts => ({
  readSetup, projectCount: async () => 0, fleetSessions: () => 0, anyStart: () => false, signInArmed: false, ...over,
});
const ok = (content: string) => async (): Promise<MeasuredRead> => ({ ok: true, content });

describe('readFirstRunFacts', () => {
  it('an absent file is absent; an unreadable one is unreadable', async () => {
    expect((await readFirstRunFacts(ports(async () => ({ ok: false, reason: 'absent' })))).setup).toEqual({ kind: 'absent' });
    expect((await readFirstRunFacts(ports(async () => ({ ok: false, reason: 'unreadable' })))).setup).toEqual({ kind: 'unreadable' });
  });

  it.each([
    ['not json', { kind: 'unreadable' }],
    ['[1]', { kind: 'unreadable' }],
    ['null', { kind: 'unreadable' }],
    ['{"version":1,"claude":null}', { kind: 'read', claude: null }],
    ['{"version":1}', { kind: 'read', claude: null }],
    ['{"claude":{"state":"already","at":1}}', { kind: 'read', claude: 'already' }],
    ['{"claude":{"at":1}}', { kind: 'unreadable' }],
    ['{"claude":7}', { kind: 'unreadable' }],
  ] as const)('record %s', async (text, setup) => {
    expect((await readFirstRunFacts(ports(ok(text)))).setup).toEqual(setup);
  });

  it('a throwing project count is unmeasured', async () => {
    const facts = await readFirstRunFacts(ports(ok('{}'), { projectCount: async () => { throw new Error('boom'); } }));
    expect(facts.projects).toBe('unmeasured');
  });

  it('the other ports pass through', async () => {
    const facts = await readFirstRunFacts(ports(ok('{}'), { projectCount: async () => 3, fleetSessions: () => 'unmeasured', anyStart: () => true, signInArmed: true }));
    expect(facts).toMatchObject({ projects: 3, fleetSessions: 'unmeasured', anyStart: true, signInArmed: true });
  });
});

describe('projectCountOf', () => {
  const walked = (over: Partial<Parameters<typeof projectCountOf>[0]>): Parameters<typeof projectCountOf>[0] =>
    ({ projects: [], registry: 'listed', walk: 'measured', unreadable: [], ...over });

  it('a listed registry and a measured walk that found nothing is a measured 0 (control)', () => {
    expect(projectCountOf(walked({}))).toBe(0);
  });
  it('an unlistable registry with an empty measured walk is unmeasured, not 0', () => {
    expect(projectCountOf(walked({ registry: 'unlistable' }))).toBe('unmeasured');
  });
  it('an unreadable entry under the root with nothing listed is unmeasured, not 0', () => {
    expect(projectCountOf(walked({ unreadable: ['project-a'] }))).toBe('unmeasured');
  });
  it('an unmeasured walk with nothing listed is unmeasured', () => {
    expect(projectCountOf(walked({ walk: 'unmeasured' }))).toBe('unmeasured');
  });
  it('a project that was listed stands, whatever else was unread', () => {
    expect(projectCountOf(walked({ projects: [{}], registry: 'unlistable', walk: 'unmeasured', unreadable: ['project-b'] }))).toBe(1);
  });
});

const PASS = 'correct horse battery staple';
const FAST: ScryptParams = { n: 1024, r: 8, p: 1, keylen: 32 };

async function server(armed: boolean, record?: string, fleetMode: 'local' | 'remote' = 'local'): Promise<FastifyInstance> {
  const home = mkTmp('ccrc-setup-route-');
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  if (record !== undefined) writeFileSync(path.join(home, '.ccrc', 'setup.json'), record);
  if (armed) writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine(PASS, FAST, 1)}\n`, { mode: 0o600 });
  const base = testDeps(home, recorder().run);
  const a = await buildServer({ ...base, cfg: { ...base.cfg, authEnabled: armed, fleetMode } });
  await a.ready();
  app = a;
  return a;
}

describe('GET /api/setup on the real server', () => {
  it('dark, with the record written: claude done, nothing ever ran', async () => {
    const a = await server(false, '{"version":1,"claude":{"state":"already","at":1},"github":null,"project":null,"session":null}');
    const res = await a.inject({ method: 'GET', url: '/api/setup' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ claude: 'done', everRan: false, signInArmed: false, claudeCommand: 'overlord setup --claude' });
  });

  it('dark, with no record: claude open', async () => {
    const a = await server(false);
    expect((await a.inject({ method: 'GET', url: '/api/setup' })).json()).toMatchObject({ claude: 'open' });
  });

  // The coordinator's ruling (call 3822): on the server box of a two-box fleet the terminal finish's record is on the
  // other box, so the server never answers step 1 as open there. It serves no first-run read at all: the console reads
  // a 404 as absent and draws its old empty state, never the panel.
  it('remote fleet mode, with no record here: no first-run read (404), never open', async () => {
    const a = await server(false, undefined, 'remote');
    const res = await a.inject({ method: 'GET', url: '/api/setup' });
    expect(res.statusCode, res.body).toBe(404);
    expect(res.body).not.toContain('"claude"');
  });

  it('local mode is served: the control for the remote case', async () => {
    const a = await server(false, undefined, 'local');
    expect((await a.inject({ method: 'GET', url: '/api/setup' })).statusCode).toBe(200);
  });

  it('armed: 401 with no session, 200 with one', async () => {
    const a = await server(true);
    const no = await a.inject({ method: 'GET', url: '/api/setup' });
    expect([no.statusCode, (no.json() as { error?: string }).error]).toEqual([401, 'unauthenticated']);
    const login = await a.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASS } });
    expect(login.statusCode, login.body).toBe(204);
    const sc = login.headers['set-cookie'];
    const line = Array.isArray(sc) ? sc[0]! : String(sc);
    const res = await a.inject({ method: 'GET', url: '/api/setup', headers: { cookie: line.slice(0, line.indexOf(';')) } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ signInArmed: true });
  });
});

const startRow = { sessionId: 'lane-a-project-a', reportId: 'r-1', uuid: '11111111-2222-3333-4444-555555555555', source: 'startup',
  model: 'claude-opus-5-5', rowIncarnation: null, reportedAt: 1_800_000_000_000, receivedAt: 1_800_000_000_000 };
const coordStore = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-setup-coord-'), '.ccrc', 'coord.db')));

describe('anyStart on a real coord database', () => {
  it('an empty start table answers any: false', () => {
    const s = coordStore();
    expect(anyStart(s.db)).toEqual({ ok: true, any: false });
    s.db.close();
  });

  it('after one start is written it answers any: true', () => {
    const s = coordStore();
    expect(s.insertStart(startRow).ok).toBe(true);
    expect(anyStart(s.db)).toEqual({ ok: true, any: true });
    s.db.close();
  });

  it('a closed database answers ok: false, never any: false', () => {
    const s = coordStore();
    s.db.close();
    expect(anyStart(s.db)).toMatchObject({ ok: false });
  });
});

describe('GET /api/setup reads the start table through the coord store the server holds', () => {
  // A watcher that has listed a fleet of no sessions: the one thing the route reads of it. Every other method answers
  // nothing, as a watcher that has not swept yet does.
  const emptyFleetWatcher = (): FleetWatcher => new Proxy({}, {
    get: (_t, name) => (name === 'currentFleetListing' ? () => ({ sessions: [], listedAt: Date.now() }) : () => undefined),
  }) as unknown as FleetWatcher;

  async function withCoord(seed: boolean): Promise<FastifyInstance> {
    const home = mkTmp('ccrc-setup-route-');
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    const coord = coordStore();
    if (seed) expect(coord.insertStart(startRow).ok).toBe(true);
    const base = testDeps(home, recorder().run);
    const a = await buildServer({ ...base, coord, cfg: { ...base.cfg, authEnabled: false, fleetMode: 'local' } }, undefined, emptyFleetWatcher());
    await a.ready();
    app = a;
    return a;
  }

  it('one start recorded: everRan true, session done', async () => {
    const a = await withCoord(true);
    expect((await a.inject({ method: 'GET', url: '/api/setup' })).json()).toMatchObject({ everRan: true, session: 'done' });
  });

  it('no start recorded, no session listed: everRan false, session open (a measured false, not unmeasured)', async () => {
    const a = await withCoord(false);
    expect((await a.inject({ method: 'GET', url: '/api/setup' })).json()).toMatchObject({ everRan: false, session: 'open' });
  });
});

describe('no box-token lane', () => {
  const root = path.resolve(__dirname, '..', '..');
  const TOKEN = /requireMailToken|checkMailToken|MAIL_TOKEN_HEADER|x-ccrc-mail-token/;
  it('the route file names no box-token function, and the gate has no EXEMPT row for it', () => {
    expect(readFileSync(path.join(root, 'server/src/setup/routes.ts'), 'utf8')).not.toMatch(TOKEN);
    // The gate's own table, read by key: a text read of gate.ts would be a literal source pin (ARCH-06's ratchet).
    expect(EXEMPT.has(exemptKey('GET', '/api/setup')!)).toBe(false);
  });
  it('control: the pattern sees a planted call, and the table answers for an exempt row', () => {
    expect('requireMailToken(req, reply);').toMatch(TOKEN);
    expect(EXEMPT.has(exemptKey('HEAD', '/health')!)).toBe(true);
  });
});
