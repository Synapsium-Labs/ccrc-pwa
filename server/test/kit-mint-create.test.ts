// Kit W3, Tasks 2-3 (plan docs/superpowers/plans/2026-12-01-kit-w3-all-lanes.md): every create the server makes mints its role's
// kit. `routeWithKit` (unit), then the console's creates (`POST /api/sessions`, `POST /api/projects/:project/workspaces`, plain and
// named) over `buildServer` with a recording runner, then the Overlord's create (the body adapter's argv and the designation's
// `kitRoute` port). Every case that needs a stored row sets it with `setLaneArm`, so none waits on the migration that seeds the
// three new rows; the seeded-row assertions are their own describe at the end.
import { describe, it, expect, afterEach, afterAll, beforeAll, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Runner } from '../src/exec.js';
import { buildServer } from '../src/server.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { routeWithKit } from '../src/kit/kitDispatch.js';
import { parseKitRoute } from '../src/kit/kitRoute.js';
import { ccdOverlordBody, type OverlordBodyDeps } from '../src/coord/overlordBody.js';
import { registerOverlordRoutes, type CreateAnswer, type OverlordBody, type OverlordRouteDeps } from '../src/coord/overlordRoutes.js';
import { DESIGNATE_LANES } from '../src/coord/overlordDesignation.js';
import type { CcdResult, RunCcd } from '../src/coord/ports.js';
import type { AuthorityAppender } from '../src/coord/overlordDesignationStore.js';
import type { AuthorityAppend } from '../src/coord/overlordAuthorityJournal.js';
import type { AccountGate } from '../src/accounts/gate.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { ACTOR_FLAGS_CAP, KIT_LIVE_CAP, KIT_ROLES_CAP, KIT_ROUTE_CAP, POOLS_CAP, ROUTE_ARGV_CAP, WS_TITLE_CAP, WS_WRAPPER_CAP } from '../src/ccdargv.js';
import type { RouteFields } from '../../shared/api.js';
import { DESIGNATE_CCD_WORDS, OVERLORD_PROJECT } from '../../shared/overlord-designation.js';
import { KIT_LAUNCH_OVERLORD_LANE, KIT_LAUNCH_PLAIN_LANE, KIT_LAUNCH_WORKER_LANE } from '../../shared/lane-arm.js';
import { fakeTime } from './fakeTime.js';
import { ROSTER, limit } from './sim/designationSets.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const PROJECT = 'project-a';
const freshCoord = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-kit-mint-'), '.ccrc', 'coord.db')));
const ROUTE_CAPS = ['ws-add', ROUTE_ARGV_CAP, KIT_ROUTE_CAP];
const ALL_CAPS = [...ROUTE_CAPS, KIT_LIVE_CAP, KIT_ROLES_CAP];
const fleetOf = (ccdVerbs: string[]) => ({ ccdVerbs });
const kitOf = (r: RouteFields | null): string | undefined => r?.kit;

afterAll(() => removeTmpFixtures());

describe('routeWithKit', () => {
  it('no coordination store: the route is returned as it came', () => {
    const route = { class: 'opus' };
    expect(routeWithKit(undefined, fleetOf(ALL_CAPS), 'plain', PROJECT, route)).toBe(route);
    expect(routeWithKit(undefined, fleetOf(ALL_CAPS), 'plain', PROJECT, null)).toBeNull();
  });

  it('the plain row in shadow, the caps standing: the kit is added with mode shadow, and the route\'s other fields are kept', () => {
    const c = freshCoord();
    c.setLaneArm(KIT_LAUNCH_PLAIN_LANE, 'shadow', 1);
    const out = routeWithKit(c, fleetOf(ALL_CAPS), 'plain', PROJECT, { class: 'opus', effort: 'high' });
    expect(out).toMatchObject({ class: 'opus', effort: 'high' });
    expect(parseKitRoute(kitOf(out)!)).toMatchObject({ mode: 'shadow', role: 'plain' });
  });

  it('a null route becomes a route holding the kit alone', () => {
    const c = freshCoord();
    c.setLaneArm(KIT_LAUNCH_PLAIN_LANE, 'shadow', 1);
    const out = routeWithKit(c, fleetOf(ALL_CAPS), 'plain', PROJECT, null);
    expect(Object.keys(out ?? {})).toEqual(['kit']);
  });

  it('the plain row live with kit-live-v1 and kit-roles-v1: the kit is live', () => {
    const c = freshCoord();
    c.setLaneArm(KIT_LAUNCH_PLAIN_LANE, 'live', 1);
    expect(parseKitRoute(kitOf(routeWithKit(c, fleetOf(ALL_CAPS), 'plain', PROJECT, null))!)).toMatchObject({ mode: 'live', role: 'plain' });
  });

  it('the plain row live, kit-live-v1 absent: the kit is shadow', () => {
    const c = freshCoord();
    c.setLaneArm(KIT_LAUNCH_PLAIN_LANE, 'live', 1);
    expect(parseKitRoute(kitOf(routeWithKit(c, fleetOf([...ROUTE_CAPS, KIT_ROLES_CAP]), 'plain', PROJECT, null))!)!.mode).toBe('shadow');
  });

  it('without kit-roles-v1: the route is returned as it came, and nothing is logged', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const c = freshCoord();
      c.setLaneArm(KIT_LAUNCH_PLAIN_LANE, 'live', 1);
      const route = { class: 'opus' };
      expect(routeWithKit(c, fleetOf([...ROUTE_CAPS, KIT_LIVE_CAP]), 'plain', PROJECT, route)).toBe(route);
      expect(warn).not.toHaveBeenCalled();
    } finally { warn.mockRestore(); }
  });

  it('the plain row absent: the route is returned as it came, and nothing is logged', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const c = freshCoord();
      c.db.exec(`DELETE FROM lane_arm_settings WHERE lane = '${KIT_LAUNCH_PLAIN_LANE}'`);
      const route = { class: 'opus' };
      expect(routeWithKit(c, fleetOf(ALL_CAPS), 'plain', PROJECT, route)).toBe(route);
      expect(warn).not.toHaveBeenCalled();
    } finally { warn.mockRestore(); }
  });

  it('the kit store unreadable: the route is returned as it came, with one warning naming store-unreadable', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const c = freshCoord();
      c.setLaneArm(KIT_LAUNCH_PLAIN_LANE, 'shadow', 1);
      c.db.exec('DROP TABLE kit_packages');
      const route = { class: 'opus' };
      expect(routeWithKit(c, fleetOf(ALL_CAPS), 'plain', PROJECT, route)).toBe(route);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]![0])).toContain('store-unreadable');
    } finally { warn.mockRestore(); }
  });

  it('a box without kit-route-v1: the route is returned as it came, with one warning naming no-kit-route-cap', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const c = freshCoord();
      c.setLaneArm(KIT_LAUNCH_PLAIN_LANE, 'shadow', 1);
      const route = { class: 'opus' };
      expect(routeWithKit(c, fleetOf(['ws-add', ROUTE_ARGV_CAP, KIT_ROLES_CAP]), 'plain', PROJECT, route)).toBe(route);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]![0])).toContain('no-kit-route-cap');
    } finally { warn.mockRestore(); }
  });

  it('asks the role\'s own row: the overlord role reads the overlord row, not the plain one', () => {
    const c = freshCoord();
    c.setLaneArm(KIT_LAUNCH_PLAIN_LANE, 'shadow', 1);
    c.setLaneArm(KIT_LAUNCH_OVERLORD_LANE, 'shadow', 1);
    c.db.exec(`DELETE FROM lane_arm_settings WHERE lane = '${KIT_LAUNCH_OVERLORD_LANE}'`);
    expect(routeWithKit(c, fleetOf(ALL_CAPS), 'overlord', OVERLORD_PROJECT, null)).toBeNull();
    c.setLaneArm(KIT_LAUNCH_OVERLORD_LANE, 'shadow', 2);
    expect(parseKitRoute(kitOf(routeWithKit(c, fleetOf(ALL_CAPS), 'overlord', OVERLORD_PROJECT, null))!)).toMatchObject({ role: 'overlord' });
  });
});

// ── the console's creates ───────────────────────────────────────────────────────────────────────────────────────────────

let open: FastifyInstance | null = null;
afterEach(async () => { await open?.close(); open = null; });

interface Boot { app: FastifyInstance; calls: string[][]; coord: CoordStore; home: string }
async function boot(o: { verbs: string[]; plain?: 'shadow' | 'live' | 'absent'; registry?: string[]; unlisted?: boolean }): Promise<Boot> {
  const home = mkTmp('ccrc-kit-mint-create-');
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  for (const id of o.registry ?? []) writeFileSync(path.join(reg, `${id}.uuid`), 'u-1');
  const calls: string[][] = [];
  const run: Runner = async (_cmd, args) => { calls.push(args); return { ran: true, code: 0, stdout: '', stderr: '' }; };
  const base = testDeps(home, run);
  // `unlisted`: the registry directory's listing is not measured (its readdir answers null); every other directory reads as before.
  const deps = o.unlisted !== true ? base : {
    ...base,
    io: {
      ...base.io,
      readdir: async (dir: string, ...rest: unknown[]) =>
        dir === base.cfg.registryDir ? null : (base.io.readdir as (d: string, ...r: unknown[]) => Promise<string[] | null>)(dir, ...rest),
      readdirMeasured: async (dir: string, ...rest: unknown[]) =>
        dir === base.cfg.registryDir
          ? { ok: false as const, reason: 'unreadable' as const }
          : (base.io.readdirMeasured as (d: string, ...r: unknown[]) => Promise<never>)(dir, ...rest),
    },
  } as typeof base;
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  if (o.plain === 'absent') coord.db.exec(`DELETE FROM lane_arm_settings WHERE lane = '${KIT_LAUNCH_PLAIN_LANE}'`);
  else coord.setLaneArm(KIT_LAUNCH_PLAIN_LANE, o.plain ?? 'shadow', 1);
  const app = await buildServer({ ...deps, coord, fleetState: { connected: true, downSince: null, ccdVerbs: o.verbs, rosterFp: null, build: null } });
  open = app;
  return { app, calls, coord, home };
}

const KIT_RE = /^kit=v1:(shadow|live):plain:[0-9a-f]{64}:ccrc=builtin$/;
const kitTokens = (argv: string[]): string[] => argv.filter((t) => t.startsWith('kit='));
const sessions = (app: FastifyInstance, payload: object) => app.inject({ method: 'POST', url: '/api/sessions', payload });
const workspaces = (app: FastifyInstance, payload?: object) => app.inject({ method: 'POST', url: `/api/projects/${PROJECT}/workspaces`, ...(payload === undefined ? {} : { payload }) });
const SESSION_VERBS = [...ALL_CAPS, 'enable', 'start'];
const NAMED_VERBS = [...ALL_CAPS, ACTOR_FLAGS_CAP, WS_TITLE_CAP, WS_WRAPPER_CAP];

describe('the console\'s creates send the plain role\'s kit (Kit W3)', () => {
  it('the plain workspace create sends --route kit=v1:shadow:plain:… when the plain row stands and the caps are advertised', async () => {
    const { app, calls } = await boot({ verbs: ALL_CAPS });
    expect((await workspaces(app)).statusCode).toBe(200);
    const argv = calls.find((c) => c[0] === 'ws-add')!;
    const toks = kitTokens(argv);
    expect(toks).toHaveLength(1);
    expect(toks[0]).toMatch(KIT_RE);
    expect(argv[argv.indexOf(toks[0]!) - 1]).toBe('--route');
    expect(toks[0]).toContain(':shadow:');
  });

  it('the named create sends the kit too, behind --title and with the project and slug after the route', async () => {
    const { app, calls } = await boot({ verbs: NAMED_VERBS });
    const res = await workspaces(app, { name: 'Login cleanup' });
    expect(res.statusCode).toBe(200);
    const argv = calls.find((c) => c[0] === 'ws-add')!;
    expect(argv.slice(0, 3)).toEqual(['ws-add', '--title', 'Login cleanup']);
    expect(kitTokens(argv)).toHaveLength(1);
    expect(kitTokens(argv)[0]).toMatch(KIT_RE);
    expect(argv.indexOf(kitTokens(argv)[0]!)).toBeLessThan(argv.indexOf(PROJECT));
  });

  it('a creation through /api/sessions sends the kit on start and on enable', async () => {
    for (const enable of [false, true]) {
      const { app, calls } = await boot({ verbs: SESSION_VERBS });
      expect((await sessions(app, { wrapper: 'lane-a', project: 'demo', enable })).statusCode).toBe(200);
      const argv = calls.find((c) => c[0] === (enable ? 'enable' : 'start'))!;
      expect(kitTokens(argv)).toHaveLength(1);
      expect(kitTokens(argv)[0]).toMatch(KIT_RE);
      await app.close(); open = null;
    }
  });

  it('a REVIVAL of an existing id sends no kit (a kit is mint-only)', async () => {
    const { app, calls } = await boot({ verbs: SESSION_VERBS, registry: ['lane-a-demo'] });
    expect((await sessions(app, { wrapper: 'lane-a', project: 'demo', enable: false })).statusCode).toBe(200);
    const argv = calls.find((c) => c[0] === 'start')!;
    expect(argv.join(' ')).not.toContain('kit=');
  });

  // Review fix round 1 (F2): a kit is minted only on a MEASURED absence of the id. A listing that was not measured cannot tell a
  // creation from a revival, so the create goes ahead as it did before Kit W3 (or is refused by the pool read) and carries no kit.
  it.each([
    ['a standing row', ['lane-a-demo']],
    ['no row', []],
  ] as const)('the registry listing not measured (%s): /api/sessions never sends a kit, on start or on enable', async (_name, registry) => {
    for (const enable of [false, true]) {
      const { app, calls } = await boot({ verbs: SESSION_VERBS, registry: [...registry], unlisted: true });
      const res = await sessions(app, { wrapper: 'lane-a', project: 'demo', enable });
      // What the route does today on an unlisted registry: the pool read refuses (503) before ccd is reached, so no argv at all
      // goes out; the point held either way is that no `kit=` is ever sent unless the absence was measured.
      expect(res.statusCode).toBe(503);
      expect(calls).toEqual([]);
      for (const argv of calls) expect(argv.join(' '), argv.join(' ')).not.toContain('kit=');
      await app.close(); open = null;
    }
  });

  // The arm that DOES reach ccd on an unmeasured listing: a declared crossing reads no pools, so the start goes out. With a standing
  // row it is a revival ccd would refuse `kit-mint-only` for the whole call had a kit ridden (review 4574 F2's failure); it
  // succeeds with no kit, as on main. Measured red against the old condition (`revival ? … : routeWithKit(…)`).
  it('the registry listing not measured, a crossing start of a STANDING row: ccd is reached with no kit, on start and on enable', async () => {
    for (const enable of [false, true]) {
      const { app, calls } = await boot({ verbs: [...SESSION_VERBS, POOLS_CAP], registry: ['lane-a-demo'], unlisted: true });
      const res = await sessions(app, { wrapper: 'lane-a', project: 'demo', enable, crossPool: true });
      expect(res.statusCode, res.body).toBe(200);
      expect(calls.length).toBe(1);
      expect(calls[0]!.join(' ')).not.toContain('kit=');
      await app.close(); open = null;
    }
  });

  it('the plain row live with kit-live-v1 and kit-roles-v1 standing: the kit is live', async () => {
    const { app, calls } = await boot({ verbs: ALL_CAPS, plain: 'live' });
    expect((await workspaces(app)).statusCode).toBe(200);
    expect(kitTokens(calls.find((c) => c[0] === 'ws-add')!)[0]).toContain(':live:plain:');
  });

  it('Review Focus 1: the row live and kit-live-v1 standing but kit-roles-v1 absent: every create succeeds with no kit', async () => {
    const verbs = [...ROUTE_CAPS, KIT_LIVE_CAP, 'enable', 'start', ACTOR_FLAGS_CAP, WS_TITLE_CAP, WS_WRAPPER_CAP];
    const { app, calls } = await boot({ verbs, plain: 'live' });
    expect((await workspaces(app)).statusCode).toBe(200);
    expect((await workspaces(app, { name: 'Login cleanup' })).statusCode).toBe(200);
    expect((await sessions(app, { wrapper: 'lane-a', project: 'demo', enable: false })).statusCode).toBe(200);
    expect(calls.length).toBeGreaterThanOrEqual(3);
    for (const argv of calls) expect(argv.join(' '), argv.join(' ')).not.toContain('kit=');
  });

  it('the plain row absent: no kit rides and the create succeeds', async () => {
    const { app, calls } = await boot({ verbs: ALL_CAPS, plain: 'absent' });
    expect((await workspaces(app)).statusCode).toBe(200);
    expect(calls.find((c) => c[0] === 'ws-add')!.join(' ')).not.toContain('kit=');
  });

  it('a box without route-argv-v1 or kit-route-v1: the create goes bare, as before', async () => {
    const { app, calls } = await boot({ verbs: ['ws-add', KIT_ROLES_CAP] });
    expect((await workspaces(app)).statusCode).toBe(200);
    expect(calls).toEqual([['ws-add', PROJECT]]);
  });

  it('an operator body naming kit in route is still refused, and nothing reaches ccd', async () => {
    const { app, calls } = await boot({ verbs: SESSION_VERBS });
    const kit = `v1:shadow:plain:${'a'.repeat(64)}:ccrc=builtin`;
    for (const res of [await sessions(app, { wrapper: 'lane-a', project: 'demo', route: { kit } }), await workspaces(app, { route: { kit } })]) {
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ ok: false });
    }
    expect(calls).toEqual([]);
  });
});

// ── the Overlord's create ───────────────────────────────────────────────────────────────────────────────────────────────

const ID = 'overlord-a1b2c3d4';
const SLUG = 'a1b2c3d4';
const GEN = '11111111-2222-4333-8444-555555555555';
const ok = (stdout = ''): CcdResult => ({ ran: true, ok: true, stdout, stderr: '', killed: false, signal: null, exitCode: 0 });
const KIT = `v1:shadow:overlord:${'b'.repeat(64)}:ccrc=builtin`;

describe('the Overlord\'s create (Kit W3)', () => {
  const body = (calls: string[][]) => {
    const run: RunCcd = async (argv) => { calls.push([...argv]); return ok(); };
    const deps: OverlordBodyDeps = {
      runCcd: run, fleetState: () => ({ ccdVerbs: ['project-add', 'route-v1', 'pool-set', 'keep-awake-v1', 'ws-title-v1', 'ws-wrapper-v1'] }),
      projects: async () => ['demo'], rowOf: async () => ({ kind: 'absent' }),
      generationOf: async () => ({ kind: 'value', v: GEN }), stop: async () => ({ ok: true, absent: false }), env: {},
    };
    return ccdOverlordBody(deps);
  };
  const BASE = { class: 'opus', profile: 'overlord', profiledigest: 'deadbeefdeadbeef' };

  it('a route holding a kit: the ws-add argv carries --route kit=<value>', async () => {
    const calls: string[][] = [];
    expect(await body(calls).create(SLUG, ID, 'lane-a', { ...BASE, kit: KIT }, null)).toEqual({ ok: true, generation: GEN });
    const i = calls[0]!.indexOf(`kit=${KIT}`);
    expect(i).toBeGreaterThan(0);
    expect(calls[0]![i - 1]).toBe('--route');
  });

  it('a route with no kit: the argv is byte-equal to today\'s', async () => {
    const calls: string[][] = [];
    await body(calls).create(SLUG, ID, 'lane-a', BASE, null);
    expect(calls[0]).toEqual(['ws-add', '--title', 'Overlord', '--wrapper', 'lane-a',
      '--route', 'class=opus', '--route', 'profile=overlord', '--route', `profiledigest=${BASE.profiledigest}`, 'overlord', SLUG]);
  });
});

describe('the designation door applies its kitRoute port to the create\'s route (Kit W3)', () => {
  let template = '';
  const opened: DatabaseSync[] = [];
  const apps: FastifyInstance[] = [];
  beforeAll(() => { template = path.join(mkTmp('ccrc-kit-overlord-template-'), 'coord.db'); openCoordDb(template).close(); });
  afterEach(async () => { for (const a of apps.splice(0)) await a.close(); for (const d of opened.splice(0)) { try { d.close(); } catch { /* closed */ } } });

  const HEALTHY = Object.fromEntries(['lane-a', 'lane-b', 'lane-c', 'lane-d', 'lane-pay'].map((id) => [id, limit()]));
  const PAYLOAD = { model: 'opus', accountPools: { pools: ['pool-a', 'pool-b'], untagged: false } };

  // `mk` binds the port to the run's own store (the real `routeWithKit` needs it); it wins over `kitRouteIn`.
  async function start(kitRouteIn: OverlordRouteDeps['kitRoute'], mk?: (coord: CoordStore) => OverlordRouteDeps['kitRoute']): Promise<{ routes: RouteFields[]; status: number }> {
    const dir = path.join(mkTmp('ccrc-kit-overlord-route-'), '.ccrc');
    mkdirSync(dir, { recursive: true });
    copyFileSync(template, path.join(dir, 'coord.db'));
    const db = openCoordDb(path.join(dir, 'coord.db'));
    opened.push(db);
    const coord = new CoordStore(db);
    for (const lane of DESIGNATE_LANES) coord.setLaneArm(lane, 'live', 1);
    coord.setLaneArm(KIT_LAUNCH_OVERLORD_LANE, 'live', 1);
    const kitRoute = mk === undefined ? kitRouteIn : mk(coord);
    const routes: RouteFields[] = [];
    const fake: OverlordBody = {
      ensureProject: async () => ({ ok: true }),
      create: async (_slug, _id, _w, route): Promise<CreateAnswer> => { routes.push({ ...route }); return { ok: true, generation: GEN }; },
      writeSet: async () => ({ ok: true }), clearProfile: async () => ({ ok: true }), writeClass: async () => ({ ok: true }),
      poolAnswer: async () => ({ kind: 'answer', answer: { side: 'set:pool-a', verdict: 'serve', poolSide: 'account', poolState: 'untagged', crossing: 'none', account: 'lane-a' } }) as never,
      keepAwake: async () => ({ ok: true, foreign: [] }), ensure: async () => ({ ok: true }), stop: async () => ({ ok: true, absent: false }),
    };
    const gate = ((_req, _reply) => ({ pass: true, actor: gateActorOf('device-a', 'abcdef0123456789'), sessionIdHash: 'abcdef0123456789' })) as AccountGate;
    const journal: AuthorityAppender = { appendInTx: () => ({ ok: true, kind: 'appended', record: {} }) as unknown as AuthorityAppend };
    const time = fakeTime();
    const app = Fastify({ logger: false });
    registerOverlordRoutes(app, {
      gate, identity: attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) }),
      serial: (fn) => fn(), coord, journal, body: fake,
      host: { deliver: async () => ({ kind: 'sent' }) } as unknown as OverlordRouteDeps['host'],
      clock: time.ports.clock, entropy: time.ports.entropy, dec: () => null,
      ...(kitRoute === undefined ? {} : { kitRoute }),
      facts: {
        ccdWords: () => [...DESIGNATE_CCD_WORDS], serverWords: ['continuity-v1'], builds: () => 'agreed', roster: () => ROSTER,
        limits: async () => HEALTHY, shares: async () => ({ kind: 'absent' }), authority: () => ({ kind: 'coherent' }),
      },
    } as OverlordRouteDeps);
    await app.ready();
    apps.push(app);
    const res = await app.inject({ method: 'POST', url: '/api/overlord/designate', payload: PAYLOAD });
    // The create runs after the answer is sent (the door answers 202); wait for it.
    for (let i = 0; i < 400 && routes.length === 0; i++) await new Promise((r) => setTimeout(r, 5));
    return { routes, status: res.statusCode };
  }

  it('with kitRoute bound, the create\'s route carries the kit the port returned, beside class, profile and profiledigest', async () => {
    const { routes } = await start((r) => ({ ...r, kit: KIT }));
    expect(routes).toHaveLength(1);
    expect(routes[0]).toMatchObject({ class: 'opus', profile: 'overlord', kit: KIT });
    expect(routes[0]!.profiledigest).toBeTruthy();
  });

  it('without kitRoute, the create\'s route has exactly its three fields and no kit key', async () => {
    const { routes } = await start(undefined);
    expect(routes).toHaveLength(1);
    expect(Object.keys(routes[0]!).sort()).toEqual(['class', 'profile', 'profiledigest']);
  });

  // Review fix round 1 (F10): the port bound as server.ts binds it, to the REAL routeWithKit over a fleet box that lacks kit-roles-v1.
  const realPort = (fleet: { ccdVerbs: string[] }) => (coord: CoordStore): OverlordRouteDeps['kitRoute'] =>
    (route) => routeWithKit(coord, fleet, 'overlord', OVERLORD_PROJECT, route) ?? route;

  it('the real routeWithKit port, the overlord row live and kit-live-v1 standing but kit-roles-v1 absent: the create\'s route carries no kit', async () => {
    const { routes } = await start(undefined, realPort(fleetOf([...ROUTE_CAPS, KIT_LIVE_CAP])));
    expect(routes).toHaveLength(1);
    expect(Object.keys(routes[0]!).sort()).toEqual(['class', 'profile', 'profiledigest']);
  });

  it('the real routeWithKit port with every cap standing: the create\'s route carries a live overlord kit (the control of the case above)', async () => {
    const { routes } = await start(undefined, realPort(fleetOf(ALL_CAPS)));
    expect(routes).toHaveLength(1);
    expect(parseKitRoute(kitOf(routes[0]!)!)).toMatchObject({ mode: 'live', role: 'overlord' });
  });
});

describe('the Overlord\'s kit refusals log a kit-omitted word (Kit W3 review F10)', () => {
  it('the overlord layer naming a package that carries a hook: the route is returned unchanged and one kit-omitted line is logged', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const c = freshCoord();
      c.setLaneArm(KIT_LAUNCH_OVERLORD_LANE, 'live', 1);
      c.db.prepare("INSERT INTO kit_sources (name, kind, location, trusted, origin, changedAt, changedBy) VALUES ('market-a', 'github', 'org/market-a', 1, 'operator', 1, 'test')").run();
      c.db.prepare("INSERT INTO kit_packages (name, version, source, kind, parts, origin, addedAt) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run('pkg-h@market-a', '1.0.0', 'market-a', 'claude-code-plugin', JSON.stringify({ skills: [], agents: [], mcpServers: [], hookEvents: ['PreToolUse'] }), 'operator', 1);
      c.db.prepare("INSERT INTO kit_layers (scope, key, packages, updatedAt, updatedBy) VALUES ('role', 'overlord', ?, 1, 'test')").run(JSON.stringify(['pkg-h@market-a']));
      const route = { class: 'opus' };
      expect(routeWithKit(c, fleetOf(ALL_CAPS), 'overlord', OVERLORD_PROJECT, route)).toBe(route);
      expect(routeWithKit(c, fleetOf(ALL_CAPS), 'overlord', OVERLORD_PROJECT, null)).toBeNull();
      expect(warn).toHaveBeenCalledTimes(2);
      expect(String(warn.mock.calls[0]![0])).toMatch(/kit-omitted:/);
      expect(String(warn.mock.calls[0]![0])).not.toContain('minted without a kit:');
    } finally { warn.mockRestore(); }
  });
});

// ── the migration's rows (these wait on the migration that seeds the three rows) ───────────────────────────────────────

describe('the three new rows after the migrations (needs the seeding migration)', () => {
  it.each([KIT_LAUNCH_WORKER_LANE, KIT_LAUNCH_PLAIN_LANE, KIT_LAUNCH_OVERLORD_LANE] as const)('%s reads shadow with updatedAt 0', (lane) => {
    expect(freshCoord().laneArmSetting(lane)).toMatchObject({ kind: 'row', choice: 'shadow', updatedAt: 0 });
  });
});
