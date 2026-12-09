// Kit W1, Task A8: the kit's six operator doors (`server/src/kit/routes.ts`), through `fastify.inject` over a real in-memory
// coord.db and fakes for the account gate, the census (a `RunCcd` double), the live fleet and the launch-profile lane's roles.
// Every rule has a case that goes red without it: each door's happy path, each refusal word and its status, the seed's preview,
// apply and second apply, stale counts that write nothing, the step-up a layer write takes only when it widens, and a census that
// cannot be read, which is never an empty drift.
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FleetSession } from '../../shared/api.js';
import { FLEET_ROLE_NAMES, type FleetRole } from '../../shared/fleetRoles.js';
import { CENSUS_PARTS, type CensusHome, type CensusLine, type KitPackage, type LaunchCensusEntry, type LaunchCensusLine } from '../../shared/kit.js';
import { KIT_DOOR_REFUSALS, REFUSAL_STATUS } from '../../shared/refusal.js';
import { gateActorOf } from '../src/accounts/audit.js';
import type { AccountGate, AccountGateAsk } from '../src/accounts/gate.js';
import { Bus } from '../src/bus.js';
import { KIT_HOMES_CAP, KIT_LAUNCHES_CAP } from '../src/ccdargv.js';
import { openCoordDb } from '../src/coord/db.js';
import { MAIL_TOKEN_HEADER } from '../src/coord/token.js';
import { CoordStore } from '../src/coord/store.js';
import type { CcdResult, RunCcd } from '../src/coord/ports.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { OWN_HOOK_FINGERPRINT } from '../src/kit/driftOf.js';
import { encodeKitRoute, type KitPinFacts } from '../src/kit/kitRoute.js';
import { applySeed, kitEvents, kitStoreView, setLayer, setSourceTrust } from '../src/kit/kitStore.js';
import { registerKitRoutes, type KitProfileRoles, type KitRouteDeps } from '../src/kit/routes.js';
import { GatewayShadowRing } from '../src/kit/gatewayRoutes.js';
import { answerMasked, buildServer, MASKED_GET_ROUTES } from '../src/server.js';
import { FleetWatcher } from '../src/watch.js';
import { testDeps } from './helpers.js';
import { quietWatcher } from './laneQuiet.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const ACTOR = gateActorOf('Fixture browser', 'abcdef0123456789');
const ACTOR_TEXT = String(ACTOR);
const READ = Object.fromEntries(CENSUS_PARTS.map((p) => [p, 'read'])) as CensusHome['parts'];
const homeOf = (account: string, over: Partial<CensusHome> = {}): CensusHome => ({
  account, state: 'read', detail: null, parts: { ...READ }, enabledPlugins: {}, installedPlugins: [],
  marketplaces: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a' }], skills: [], agents: [], mcpServers: [], hooks: [], ...over,
});
const plugin = (key: string, hookEvents: string[] = []): CensusHome['installedPlugins'][number] =>
  ({ key, version: '1.0.0', parts: { skills: [], agents: [], mcpServers: [], hookEvents } });
/** Two readable homes both loading `pkg-a@market-a` and `pkg-h@market-a` (the second names a hook), one unreadable home. */
const CENSUS: CensusLine = {
  v: 1, verb: 'kit-homes', ok: true, homes: [
    homeOf('acct-a', { installedPlugins: [plugin('pkg-a@market-a'), plugin('pkg-h@market-a', ['Stop'])], enabledPlugins: { 'pkg-a@market-a': true, 'pkg-h@market-a': true } }),
    homeOf('acct-b', { installedPlugins: [plugin('pkg-a@market-a'), plugin('pkg-h@market-a', ['Stop'])], enabledPlugins: { 'pkg-a@market-a': true, 'pkg-h@market-a': true } }),
    { ...homeOf('acct-c'), state: 'unreadable', detail: 'home-missing' },
  ],
};
/** `ccd kit-launches --all`'s one line (`LaunchCensusLine`, read by `server/src/kit/launchCensus.ts`): one entry per live launch. */
const launchLineOf = (launches: LaunchCensusLine['launches']): LaunchCensusLine => ({ v: 1, verb: 'kit-launches', ok: true, launches });
const launchEntryOf = (id: string, fingerprints: string[] = []): LaunchCensusEntry => ({
  id, entries: [{ name: 'ccrc', version: 'builtin' }], record: null,
  settings: { state: 'read', hooks: fingerprints.map((fingerprint) => ({ event: 'Stop', fingerprint })), statusLine: false, envKeys: 0 },
});
const ran = (stdout: string, over: Partial<{ ok: boolean; stderr: string }> = {}): CcdResult =>
  ({ ran: true, ok: over.ok ?? true, stdout, stderr: over.stderr ?? '', killed: false, signal: null });
/** The store's view, which a case that reads it expects to parse. */
const storeOf = (db: DatabaseSync): Extract<ReturnType<typeof kitStoreView>, { kind: 'read' }>['value'] => {
  const v = kitStoreView(db);
  if (v.kind !== 'read') throw new Error(`the kit store is unreadable: ${v.detail}`);
  return v.value;
};

const PKG_A: KitPackage = { name: 'pkg-a@market-a', version: '1.0.0', source: 'market-a', kind: 'claude-code-plugin', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } };
const PKG_B: KitPackage = { ...PKG_A, name: 'pkg-b@market-a', version: '2.0.0' };
const PKG_H: KitPackage = { ...PKG_A, name: 'pkg-h@market-a', parts: { skills: [], agents: [], mcpServers: [], hookEvents: ['Stop'] } };

type Ask = AccountGateAsk;
interface Rig {
  app: FastifyInstance; db: DatabaseSync; asks: Ask[]; runs: number; census: { value: CcdResult | (() => CcdResult) };
  /** The `kit-launches --all` answer (Kit W3 PR B), asked only when the fleet state advertises `kit-launches-v1`; `launchRuns` counts its asks. */
  launch: { value: CcdResult | (() => CcdResult) }; launchRuns: number;
  gate: { refuse: boolean; refuseStepUpOnly: boolean };
  fleet: { sessions: FleetSession[] | null }; roles: { value: KitProfileRoles | null }; wall: { value: number };
  pins: { value: ReadonlyMap<string, KitPinFacts> | null };
  state: { value: { ccdVerbs: string[] | null } | undefined }; dbWired: { value: boolean }; token: { value: string | null };
  ring: GatewayShadowRing;
}
/** The box token the rig's server is given (`GET /api/kit/route`). */
const BOX_TOKEN = 'b'.repeat(64);
let apps: FastifyInstance[] = [];
afterEach(async () => {
  for (const a of apps) await a.close();
  apps = [];
  vi.restoreAllMocks();
  removeTmpFixtures();
});

const session = (id: string, wrapper: string, project: string, presence: NonNullable<FleetSession['presence']> = 'alive'): FleetSession =>
  ({ id, wrapper, project, presence, lifecycle: null, unmeasured: [] } as unknown as FleetSession);

async function rig(over: Partial<{ line: CensusLine; seeded: boolean }> = {}): Promise<Rig> {
  const db = openCoordDb(path.join(mkTmp('ccrc-kit-routes-'), '.ccrc', 'coord.db'));
  const r: Rig = {
    app: Fastify(), db, asks: [], runs: 0, census: { value: ran(JSON.stringify(over.line ?? CENSUS)) },
    launch: { value: ran(JSON.stringify(launchLineOf([]))) }, launchRuns: 0,
    gate: { refuse: false, refuseStepUpOnly: false }, fleet: { sessions: [] }, roles: { value: null }, wall: { value: 5_000 },
    pins: { value: new Map() }, state: { value: { ccdVerbs: [KIT_HOMES_CAP] } }, dbWired: { value: true }, token: { value: BOX_TOKEN },
    ring: new GatewayShadowRing(() => 4_000),
  };
  const gate: AccountGate = (_req, reply, ask) => {
    r.asks.push(ask);
    if (r.gate.refuse || (r.gate.refuseStepUpOnly && ask.stepUp === true)) {
      void reply.code(403).send({ ok: false, error: ask.stepUp === true ? 'step-up-required' : 'auth-off' });
      return { pass: false };
    }
    return { pass: true, actor: ACTOR, sessionIdHash: 'h' };
  };
  const runCcd: RunCcd = async (argv) => {
    r.runs += 1;
    if (argv[0] === 'kit-launches') { r.launchRuns += 1; return typeof r.launch.value === 'function' ? r.launch.value() : r.launch.value; }
    return typeof r.census.value === 'function' ? r.census.value() : r.census.value;
  };
  const deps: KitRouteDeps = {
    gate, db: () => (r.dbWired.value ? db : undefined), runCcd, fleetState: () => r.state.value, fleet: () => r.fleet.sessions,
    kitPins: () => r.pins.value, profileRoles: () => r.roles.value, now: () => r.wall.value, gateway: () => r.ring.view(),
    mailToken: () => r.token.value,
  };
  registerKitRoutes(r.app, deps);
  apps.push(r.app);
  if (over.seeded === true) applySeed(db, seedPlan(), 'actor-seed', 1_000);
  return r;
}
const seedPlan = (): Parameters<typeof applySeed>[1] => ({
  homesRead: 2, homesUnread: ['acct-c'], packages: [PKG_A, PKG_B, PKG_H],
  sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }],
  roleLayers: [{ scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] }], majority: ['pkg-a@market-a'], leftOut: [],
});
const json = async (r: Rig, method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown): Promise<{ status: number; body: Record<string, any> }> => {
  const res = await r.app.inject({ method, url, ...(payload === undefined ? {} : { payload: payload as object }) });
  return { status: res.statusCode, body: res.json() as Record<string, any> };
};

describe('GET /api/kit', () => {
  it('answers the store view and the newest events, and works with no account gate', async () => {
    const r = await rig({ seeded: true });
    setLayer(r.db, { scope: 'project', key: 'project-a', packages: ['pkg-b@market-a'] }, 'actor-op', 2_000);
    const { status, body } = await json(r, 'GET', '/api/kit');
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, seeded: true, seededAt: 1_000 });
    expect(body['packages'].map((p: KitPackage) => p.name)).toEqual(['pkg-a@market-a', 'pkg-b@market-a', 'pkg-h@market-a']);
    expect(body['sources']).toEqual([{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }]);
    expect(body['layers']).toEqual([{ scope: 'project', key: 'project-a', packages: ['pkg-b@market-a'] }, { scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] }]);
    expect(body['events'].map((e: { act: string }) => e.act)).toEqual(['layer', 'seed']);   // newest first
    expect(r.asks).toEqual([]);
  });

  it("carries the credential gateway's record (Kit W4): empty since the ring was made, then the verdicts newest first with counts", async () => {
    const r = await rig({ seeded: true });
    expect((await json(r, 'GET', '/api/kit')).body['gateway']).toEqual({ counts: { live: {}, shadow: {} }, last: [], since: 4_000 });
    r.ring.record({ at: 4_100, launch: { kind: 'hand', id: 'hand-0123456789ab' }, service: 'linear', tool: 'linear_issue', lane: 'shadow', outcome: 'pass' });
    r.ring.record({ at: 4_200, launch: { kind: 'fleet', id: 'lane-a-project-a' }, service: 'linear', tool: 'linear_create', lane: 'shadow', outcome: 'kit-lacks-service' });
    const gw = (await json(r, 'GET', '/api/kit')).body['gateway'];
    expect(gw.counts).toEqual({ live: {}, shadow: { pass: 1, 'kit-lacks-service': 1 } });
    expect(gw.last.map((x: { at: number }) => x.at)).toEqual([4_200, 4_100]);
    expect(gw.since).toBe(4_000);
  });

  it('is capped at the newest 50 events', async () => {
    const r = await rig({ seeded: true });
    for (let i = 0; i < 60; i++) setLayer(r.db, { scope: 'project', key: 'project-a', packages: i % 2 === 0 ? [] : ['pkg-a@market-a'] }, 'actor-op', 3_000 + i);
    expect((await json(r, 'GET', '/api/kit')).body['events']).toHaveLength(50);
  });

  it('an unseeded store answers seeded:false and empty lists', async () => {
    const r = await rig();
    expect((await json(r, 'GET', '/api/kit')).body).toMatchObject({ ok: true, seeded: false, seededAt: null, packages: [], sources: [], layers: [], events: [] });
  });

  it('a stored row that does not parse answers 503 store-unreadable naming it, never a smaller store', async () => {
    const r = await rig({ seeded: true });
    r.db.prepare("UPDATE kit_packages SET kind = 'nope' WHERE name = 'pkg-b@market-a'").run();
    const { status, body } = await json(r, 'GET', '/api/kit');
    expect(status).toBe(503);
    expect(body).toMatchObject({ ok: false, error: 'store-unreadable', detail: expect.stringContaining("kit_packages row 'pkg-b@market-a'") });
  });

  it('no coordination store answers 503 store-unavailable', async () => {
    const r = await rig();
    r.dbWired.value = false;
    expect(await json(r, 'GET', '/api/kit')).toMatchObject({ status: 503, body: { error: 'store-unavailable' } });
  });
});

describe('GET /api/kit/seed and POST /api/kit/seed', () => {
  const previewExpectation = async (r: Rig) => (await json(r, 'GET', '/api/kit/seed')).body['expect'];
  const digest = '0'.repeat(64); // Syntactically valid input for a refusal that precedes plan comparison.
  it('the preview answers the plan, both counts and a plan digest, and writes nothing', async () => {
    const r = await rig();
    const { status, body } = await json(r, 'GET', '/api/kit/seed');
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, seeded: false, expect: { homesRead: 2, homesUnread: 1, digest: expect.stringMatching(/^[a-f0-9]{64}$/) } });
    expect(body['plan'].homesUnread).toEqual(['acct-c']);
    expect(body['plan'].packages.map((p: KitPackage) => p.name)).toEqual(['pkg-a@market-a', 'pkg-h@market-a']);
    expect(kitEvents(r.db, 10)).toEqual([]);
    expect(r.asks).toEqual([]);
  });

  it('a seeded store answers { seeded: true } and asks ccd nothing', async () => {
    const r = await rig({ seeded: true });
    expect((await json(r, 'GET', '/api/kit/seed')).body).toEqual({ ok: true, seeded: true });
    expect(r.runs).toBe(0);
  });

  it('apply with the preview expectation seeds the store, asks the gate with the census cap and a step-up, and records the actor', async () => {
    const r = await rig();
    const { status, body } = await json(r, 'POST', '/api/kit/seed', { expect: await previewExpectation(r) });
    expect(status).toBe(200);
    // One role layer per fleet role (`seedOf.ts`): the researcher's made it eight (W2r PR 2).
    expect(body).toEqual({ ok: true, seeded: true, packages: 2, sources: 1, layers: FLEET_ROLE_NAMES.length });
    expect(r.asks).toEqual([{ cap: KIT_HOMES_CAP, stepUp: true }]);
    expect(kitEvents(r.db, 10)).toEqual([{ at: 5_000, actor: ACTOR_TEXT, act: 'seed', detail: { homesRead: 2, homesUnread: ['acct-c'], packages: 2 } }]);
    expect(storeOf(r.db).packages.size).toBe(2);
  });

  it('the preview answers roleLayersHeld (sorted stored role keys), and a project layer is not one', async () => {
    const r = await rig();
    expect((await json(r, 'GET', '/api/kit/seed')).body['roleLayersHeld']).toEqual([]);
    setLayer(r.db, { scope: 'project', key: 'project-a', packages: [] }, 'actor-op', 1_000);
    expect((await json(r, 'GET', '/api/kit/seed')).body['roleLayersHeld']).toEqual([]);
    setLayer(r.db, { scope: 'role', key: 'worker', packages: [] }, 'actor-op', 1_100);
    setLayer(r.db, { scope: 'role', key: 'reviewer', packages: [] }, 'actor-op', 1_200);
    expect((await json(r, 'GET', '/api/kit/seed')).body['roleLayersHeld']).toEqual(['reviewer', 'worker']);
  });

  it('apply refuses role-layers-exist (409) over a stored role layer and writes nothing; a project layer does not block it', async () => {
    const r = await rig();
    const expect0 = await previewExpectation(r);
    setLayer(r.db, { scope: 'role', key: 'worker', packages: [] }, 'actor-op', 1_000);
    const res = await json(r, 'POST', '/api/kit/seed', { expect: expect0 });
    expect(res).toMatchObject({ status: 409, body: { ok: false, error: 'role-layers-exist' } });
    expect(storeOf(r.db).packages.size).toBe(0);
    expect(kitEvents(r.db, 10).map((e) => e.act)).toEqual(['layer']);
    const p = await rig();
    setLayer(p.db, { scope: 'project', key: 'project-a', packages: [] }, 'actor-op', 1_000);
    expect((await json(p, 'POST', '/api/kit/seed', { expect: await previewExpectation(p) })).status).toBe(200);
  });

  it('the preview answers leftOut, and after apply no worker session of the account reads kit-refused', async () => {
    const gone = { 'r@gone': true, 'pkg-a@market-a': true };
    const inst = [plugin('r@gone'), plugin('pkg-a@market-a')];
    const r = await rig({ line: { v: 1, verb: 'kit-homes', ok: true, homes: [
      homeOf('acct-a', { installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: { 'pkg-a@market-a': true } }),
      homeOf('acct-b', { installedPlugins: inst, enabledPlugins: gone }),
      homeOf('acct-c', { installedPlugins: inst, enabledPlugins: gone }),
    ] } });
    const pre = await json(r, 'GET', '/api/kit/seed');
    expect(pre.body['plan'].leftOut).toEqual([{ name: 'r@gone', reason: 'untrusted-source' }]);
    expect((await json(r, 'POST', '/api/kit/seed', { expect: pre.body['expect'] })).status).toBe(200);
    r.fleet.sessions = [session('acct-b-project-a', 'acct-b', 'project-a')];
    r.roles.value = { at: 4_000, roles: new Map([['acct-b-project-a', 'worker' as FleetRole]]) };
    const row = (await json(r, 'GET', '/api/kit/drift')).body['rows'][0];
    expect(row.why).toBeNull();
    expect(row.state).not.toBe('unmeasured');
  });

  it('apply again refuses already-seeded (409), before the census is read, and writes nothing more', async () => {
    const r = await rig();
    const payload = { expect: await previewExpectation(r) };
    await json(r, 'POST', '/api/kit/seed', payload);
    const runs = r.runs;
    const again = await json(r, 'POST', '/api/kit/seed', payload);
    expect(again).toMatchObject({ status: 409, body: { ok: false, error: 'already-seeded' } });
    expect(r.runs).toBe(runs);
    expect(kitEvents(r.db, 10)).toHaveLength(1);
  });

  it('stale counts refuse census-changed (409) naming the counts now, and write nothing, either count', async () => {
    const r = await rig();
    const { digest: current } = await previewExpectation(r);
    for (const stale of [{ homesRead: 3, homesUnread: 1, digest: current }, { homesRead: 2, homesUnread: 0, digest: current }]) {
      const res = await json(r, 'POST', '/api/kit/seed', { expect: stale });
      expect(res).toMatchObject({ status: 409, body: { ok: false, error: 'census-changed', now: { homesRead: 2, homesUnread: 1 } } });
    }
    expect(kitEvents(r.db, 10)).toEqual([]);
    expect(storeOf(r.db).packages.size).toBe(0);
  });

  it('equal counts with different rows refuse census-changed and write nothing', async () => {
    const r = await rig();
    const expected = await previewExpectation(r);
    const first = CENSUS.homes[0]!;
    const homes = [{ ...first, marketplaces: [...first.marketplaces, { name: 'market-new', kind: 'github', location: 'org-a/market-new' }] },
      ...CENSUS.homes.slice(1)];
    r.census.value = ran(JSON.stringify({ ...CENSUS, homes }));
    const response = await json(r, 'POST', '/api/kit/seed', { expect: expected });
    expect(response).toMatchObject({ status: 409, body: { error: 'census-changed', now: { homesRead: 2, homesUnread: 1 } } });
    expect(kitEvents(r.db, 10)).toEqual([]);
    const store = storeOf(r.db);
    expect([store.packages.size, store.sources.size, store.layers.length]).toEqual([0, 0, 0]);
  });

  it('a body without both counts and a digest is 400 bad-request before the census is read', async () => {
    const r = await rig();
    for (const bad of [undefined, {}, { expect: {} }, { expect: { homesRead: 2, homesUnread: 1 } },
      { expect: { homesRead: 2, homesUnread: 1, digest: 'not-a-digest' } },
      { expect: { homesRead: '2', homesUnread: 1, digest } }, { expect: { homesRead: -1, homesUnread: 1, digest } },
      { expect: { homesRead: 2.5, homesUnread: 1, digest } }]) {
      expect((await json(r, 'POST', '/api/kit/seed', bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect(r.runs).toBe(0);
  });

  it('a census with no readable home refuses no-homes-read (409), on the preview and on the apply', async () => {
    const r = await rig({ line: { ...CENSUS, homes: [{ ...homeOf('acct-c'), state: 'unreadable', detail: 'home-missing' }] } });
    expect(await json(r, 'GET', '/api/kit/seed')).toMatchObject({ status: 409, body: { error: 'no-homes-read' } });
    expect(await json(r, 'POST', '/api/kit/seed', { expect: { homesRead: 0, homesUnread: 1, digest } })).toMatchObject({ status: 409, body: { error: 'no-homes-read' } });
  });

  it('a gate that refuses answers and nothing is read or written', async () => {
    const r = await rig();
    r.gate.refuse = true;
    expect((await json(r, 'POST', '/api/kit/seed', { expect: { homesRead: 2, homesUnread: 1, digest } })).status).toBe(403);
    expect(r.runs).toBe(0);
    expect(kitEvents(r.db, 10)).toEqual([]);
  });

  it('a census that cannot be read answers 503 census-unreadable with ccd\'s words, and an old ccd 503 ccd-too-old', async () => {
    const r = await rig();
    r.census.value = ran('', { ok: false, stderr: 'ccd: kit-homes: no roster' });
    expect(await json(r, 'GET', '/api/kit/seed')).toMatchObject({ status: 503, body: { error: 'census-unreadable', detail: expect.stringContaining('no roster') } });
    r.state.value = { ccdVerbs: ['caps'] };
    expect(await json(r, 'GET', '/api/kit/seed')).toMatchObject({ status: 503, body: { error: 'ccd-too-old' } });
  });

  it('a store write that throws answers write-failed (503), logs it, and leaves no half-seed', async () => {
    const r = await rig();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // The seed's event insert fails inside its one transaction (the reads, which only select, are unaffected).
    r.db.exec("CREATE TRIGGER kit_events_refuse BEFORE INSERT ON kit_events BEGIN SELECT RAISE(ABORT, 'refused by the fixture'); END");
    const res = await json(r, 'POST', '/api/kit/seed', { expect: await previewExpectation(r) });
    expect(res).toMatchObject({ status: 503, body: { ok: false, error: 'write-failed' } });
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^ccrc-server: kit: the seed write failed: /));
    expect((r.db.prepare('SELECT count(*) AS c FROM kit_packages').get() as { c: number }).c).toBe(0);
  });
});

describe('PUT /api/kit/layers/:scope/:key', () => {
  const put = (r: Rig, scope: string, key: string, body: unknown) => json(r, 'PUT', `/api/kit/layers/${scope}/${key}`, body);
  const layers = (r: Rig) => storeOf(r.db).layers;

  it('a widening asks the gate for a step-up and writes the sorted, unique names, answering the row before', async () => {
    const r = await rig({ seeded: true });
    const res = await put(r, 'role', 'worker', { packages: ['pkg-b@market-a', 'pkg-a@market-a', 'pkg-b@market-a'] });
    expect(res).toMatchObject({ status: 200, body: { ok: true, scope: 'role', key: 'worker', packages: ['pkg-a@market-a', 'pkg-b@market-a'], widened: true,
      before: { scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] } } });
    expect(r.asks.at(-1)).toEqual({ cap: null, stepUp: true });
    expect(kitEvents(r.db, 1)[0]).toMatchObject({ act: 'layer', actor: ACTOR_TEXT, at: 5_000 });
  });

  it('a role write before any seed is 409 seed-first and stores nothing; the seed still applies after it', async () => {
    const r = await rig();
    expect(await put(r, 'role', 'worker', { packages: [] })).toMatchObject({ status: 409, body: { ok: false, error: 'seed-first' } });
    expect(layers(r)).toEqual([]);
    expect(kitEvents(r.db, 10)).toEqual([]);
    const pre = await json(r, 'GET', '/api/kit/seed');
    expect(pre.body['roleLayersHeld']).toEqual([]);
    expect((await json(r, 'POST', '/api/kit/seed', { expect: pre.body['expect'] })).status).toBe(200);
  });

  it('a project write before the seed is stored; a role write after the seed works', async () => {
    const r = await rig();
    expect((await put(r, 'project', 'project-a', { packages: [] })).status).toBe(200);
    expect(layers(r)).toEqual([{ scope: 'project', key: 'project-a', packages: [] }]);
    const pre = await json(r, 'GET', '/api/kit/seed');
    expect((await json(r, 'POST', '/api/kit/seed', { expect: pre.body['expect'] })).status).toBe(200);
    expect((await put(r, 'role', 'reviewer', { packages: [] })).status).toBe(200);
  });

  it('a write that only narrows (or keeps) asks the gate with no step-up, at every ask', async () => {
    const r = await rig({ seeded: true });
    expect((await put(r, 'role', 'worker', { packages: [] })).body).toMatchObject({ ok: true, widened: false, packages: [] });
    expect((await put(r, 'role', 'worker', { packages: [] })).status).toBe(200);
    expect(r.asks.length).toBeGreaterThan(0);
    for (const a of r.asks) expect(a).toEqual({ cap: null, stepUp: false });
    expect(layers(r)).toContainEqual({ scope: 'role', key: 'worker', packages: [] });   // an empty list is stored, never deleted
  });

  it('a project layer with no stored row is a widening for any name (null before reads as empty)', async () => {
    const r = await rig({ seeded: true });
    expect((await put(r, 'project', 'project-a', { packages: ['pkg-b@market-a'] })).body).toMatchObject({ widened: true, before: null });
    expect(r.asks.at(-1)).toEqual({ cap: null, stepUp: true });
  });

  it('a widening whose step-up the gate refuses writes nothing', async () => {
    const r = await rig({ seeded: true });
    r.gate.refuseStepUpOnly = true;
    expect((await put(r, 'role', 'worker', { packages: ['pkg-a@market-a', 'pkg-b@market-a'] })).status).toBe(403);
    expect(layers(r)).toEqual([{ scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] }]);
    expect(kitEvents(r.db, 10).map((e) => e.act)).toEqual(['seed']);
  });

  it('a gate that refuses at the first ask answers before the scope, the body or the store is read', async () => {
    const r = await rig({ seeded: true });
    r.gate.refuse = true;
    expect((await put(r, 'nonsense', 'worker', undefined)).status).toBe(403);
    r.dbWired.value = false;
    expect((await put(r, 'role', 'worker', { packages: [] })).status).toBe(403);
  });

  it('refuses each bad name with its own word, all 400, before any write', async () => {
    const r = await rig({ seeded: true });
    const before = kitEvents(r.db, 10).length;
    expect(await put(r, 'flow', 'worker', { packages: [] })).toMatchObject({ status: 400, body: { error: 'bad-scope' } });
    expect(await put(r, 'role', 'manager', { packages: [] })).toMatchObject({ status: 400, body: { error: 'bad-role' } });
    expect(await put(r, 'project', '.hidden', { packages: [] })).toMatchObject({ status: 400, body: { error: 'bad-project' } });
    expect(await put(r, 'project', 'bad%20name', { packages: [] })).toMatchObject({ status: 400, body: { error: 'bad-project' } });
    // The slash arrives in the decoded parameter (C7): one project name, not a path.
    expect(await put(r, 'project', 'project-a%2Fb', { packages: [] })).toMatchObject({ status: 400, body: { error: 'bad-project' } });
    expect(storeOf(r.db).layers.find((l) => l.scope === 'project')).toBeUndefined();
    for (const body of [undefined, {}, { packages: 'pkg-a@market-a' }, { packages: [1] }]) {
      expect((await put(r, 'role', 'worker', body)).body, JSON.stringify(body)).toMatchObject({ error: 'bad-request' });
    }
    expect(await put(r, 'role', 'worker', { packages: ['pkg-a@market-a', 'pkg-z@market-a'] }))
      .toMatchObject({ status: 400, body: { error: 'unknown-package', packages: ['pkg-z@market-a'] } });
    expect(kitEvents(r.db, 10)).toHaveLength(before);
  });

  it('the built-in ccrc is refused as an unknown package: every kit holds it already', async () => {
    const r = await rig({ seeded: true });
    expect(await put(r, 'role', 'worker', { packages: ['ccrc'] })).toMatchObject({ status: 400, body: { error: 'unknown-package', packages: ['ccrc'] } });
  });

  it('the Overlord\'s role layer refuses a package with a hook (spec 10); another role takes it', async () => {
    const r = await rig({ seeded: true });
    expect(await put(r, 'role', 'overlord', { packages: ['pkg-h@market-a'] })).toMatchObject({ status: 400, body: { error: 'overlord-hook', packages: ['pkg-h@market-a'] } });
    expect((await put(r, 'role', 'overlord', { packages: ['pkg-a@market-a'] })).status).toBe(200);
    expect((await put(r, 'role', 'worker', { packages: ['pkg-h@market-a'] })).status).toBe(200);
  });

  it('every one of the seven roles is a valid key', async () => {
    const r = await rig({ seeded: true });
    for (const role of ['overlord', 'auditor', 'replay', 'worker', 'reviewer', 'coordinator', 'plain']) {
      expect((await put(r, 'role', role, { packages: [] })).status, role).toBe(200);
    }
  });

  it('a stored layer row that does not parse answers store-unreadable and is never overwritten', async () => {
    const r = await rig({ seeded: true });
    r.db.prepare("UPDATE kit_layers SET packages = 'not json' WHERE key = 'worker'").run();
    expect(await put(r, 'role', 'worker', { packages: [] })).toMatchObject({ status: 503, body: { error: 'store-unreadable' } });
    expect((r.db.prepare("SELECT packages FROM kit_layers WHERE key = 'worker'").get() as { packages: string }).packages).toBe('not json');
  });

  it('no coordination store answers 503 store-unavailable', async () => {
    const r = await rig();
    r.dbWired.value = false;
    expect(await put(r, 'role', 'worker', { packages: [] })).toMatchObject({ status: 503, body: { error: 'store-unavailable' } });
  });
});

describe('PUT /api/kit/sources/:name', () => {
  const put = (r: Rig, name: string, body: unknown) => json(r, 'PUT', `/api/kit/sources/${name}`, body);

  it('trusting a source takes a step-up; distrusting it takes none; each records the actor', async () => {
    const r = await rig({ seeded: true });
    expect(await put(r, 'market-a', { trusted: false })).toMatchObject({ status: 200, body: { ok: true, name: 'market-a', trusted: false } });
    expect(r.asks).toEqual([{ cap: null, stepUp: false }]);
    expect(await put(r, 'market-a', { trusted: true })).toMatchObject({ status: 200, body: { trusted: true } });
    expect(r.asks.at(-1)).toEqual({ cap: null, stepUp: true });
    expect(kitEvents(r.db, 2).map((e) => [e.act, e.actor])).toEqual([['trust', ACTOR_TEXT], ['trust', ACTOR_TEXT]]);
  });

  it('a trust whose step-up the gate refuses changes nothing', async () => {
    const r = await rig({ seeded: true });
    await put(r, 'market-a', { trusted: false });
    r.gate.refuseStepUpOnly = true;
    expect((await put(r, 'market-a', { trusted: true })).status).toBe(403);
    expect(storeOf(r.db).sources.get('market-a')!.trusted).toBe(false);
  });

  it('an unknown source is 404 unknown-source and writes nothing', async () => {
    const r = await rig({ seeded: true });
    expect(await put(r, 'market-z', { trusted: true })).toMatchObject({ status: 404, body: { error: 'unknown-source' } });
    expect(kitEvents(r.db, 10).map((e) => e.act)).toEqual(['seed']);
  });

  it('a body that is not { trusted: boolean } is 400 bad-request, after the gate has been asked', async () => {
    const r = await rig({ seeded: true });
    for (const bad of [undefined, {}, { trusted: 'yes' }, { trusted: 1 }, { trusted: null }]) {
      expect((await put(r, 'market-a', bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect(r.asks.length).toBe(5);
    for (const a of r.asks) expect(a.stepUp).toBe(false);
  });

  it('a gate that refuses answers before the store is read', async () => {
    const r = await rig({ seeded: true });
    r.gate.refuse = true;
    r.dbWired.value = false;
    expect((await put(r, 'market-a', { trusted: false })).status).toBe(403);
  });
});

describe('GET /api/kit/drift', () => {
  const roles = (entries: Record<string, FleetRole>, at = 4_000): KitProfileRoles => ({ at, roles: new Map(Object.entries(entries)) });

  it('names each live session\'s home against its kit, with the census counts and the roles\' time; a gone session is not listed (an asleep one is)', async () => {
    const r = await rig({ seeded: true });
    r.fleet.sessions = [session('acct-a-project-a', 'acct-a', 'project-a'), session('acct-b-project-a', 'acct-b', 'project-a', 'asleep'),
      session('acct-a-project-z', 'acct-a', 'project-z', 'dead')];
    r.roles.value = roles({ 'acct-a-project-a': 'worker', 'acct-b-project-a': 'worker', 'acct-a-project-z': 'worker' });
    setLayer(r.db, { scope: 'project', key: 'project-a', packages: ['pkg-b@market-a'] }, 'actor-op', 2_000);
    const { status, body } = await json(r, 'GET', '/api/kit/drift');
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, census: { homesRead: 2, homesUnread: 1 }, rolesAt: 4_000 });
    expect(body['rows']).toHaveLength(2);
    const row = body['rows'][0];
    expect(row).toMatchObject({ sessionId: 'acct-a-project-a', account: 'acct-a', project: 'project-a', role: 'worker', state: 'differs', why: null,
      missing: ['pkg-b@market-a'], extra: ['pkg-h@market-a'], loadsNow: ['pkg-a@market-a', 'pkg-h@market-a'] });
    expect(row.kit.map((e: { name: string }) => e.name)).toEqual(['ccrc', 'pkg-a@market-a', 'pkg-b@market-a']);
    expect(r.asks).toEqual([]);
  });

  it('Kit W2: each row carries its session\'s pin through the port, re-measured against the route; none, unreadable and malformed stay apart', async () => {
    const r = await rig({ seeded: true });
    const entries = [{ name: 'ccrc', version: 'builtin', builtin: true }];
    const pin = { mode: 'shadow' as const, role: 'reviewer' as const, digest: kitDigestOf(entries), entries, ccrcVersion: '0123456789ab',
      at: 9, record: 'ok' as const, recordDetail: null };
    const route = encodeKitRoute({ mode: 'shadow', role: 'reviewer', digest: pin.digest, entries })!;
    const ids = ['acct-a-project-a', 'acct-b-project-a', 'acct-c-project-a', 'acct-d-project-a'];
    r.fleet.sessions = ids.map((id) => session(id, id.slice(0, 6), 'project-a'));
    r.pins.value = new Map<string, KitPinFacts>([
      [ids[0]!, { pin, route, routeUnreadable: false }],
      [ids[2]!, { pin: 'unreadable', route, routeUnreadable: false }],
      [ids[3]!, { pin: 'malformed', route, routeUnreadable: false }],
    ]);
    const rows = (await json(r, 'GET', '/api/kit/drift')).body['rows'];
    expect(rows.map((x: { sessionId: string; pin: unknown }) => [x.sessionId, x.pin])).toEqual([
      [ids[0], { state: 'pinned', check: 'holds', pin }],
      [ids[1], { state: 'none' }],
      [ids[2], { state: 'unreadable', detail: 'the pin on the fleet box could not be read', route: 'shadow' }],
      [ids[3], { state: 'unreadable', detail: 'the pin on the fleet box is not of its grammar', route: 'shadow' }]]);
    // The port unmeasured: every row says so, never none.
    r.pins.value = null;
    const unmeasured = (await json(r, 'GET', '/api/kit/drift')).body['rows'];
    expect(unmeasured.map((x: { pin: unknown }) => x.pin)).toEqual(ids.map(() => ({ state: 'unreadable', detail: 'the pins of this listing were not measured' })));
  });

  it('Kit W2 fix round 1: a live pin\'s launch answer rides its row (one answer per pin, kitPinComposeOf); a shadow pin and none carry none', async () => {
    const r = await rig({ seeded: true });
    const entries = [{ name: 'ccrc', version: 'builtin', builtin: true }];
    const base = { role: 'reviewer' as const, digest: kitDigestOf(entries), entries, ccrcVersion: '0123456789ab', at: 9, recordDetail: null };
    const liveRoute = encodeKitRoute({ mode: 'live', role: 'reviewer', digest: base.digest, entries })!;
    const ids = ['acct-a-project-a', 'acct-b-project-a', 'acct-c-project-a', 'acct-d-project-a', 'acct-e-project-a'];
    r.fleet.sessions = ids.map((id) => session(id, id.slice(0, 6), 'project-a'));
    r.pins.value = new Map<string, KitPinFacts>([
      [ids[0]!, { pin: { ...base, mode: 'live', record: 'ok' }, route: liveRoute, routeUnreadable: false }],
      [ids[1]!, { pin: { ...base, mode: 'live', record: 'package-absent', recordDetail: 'pkg-b' }, route: liveRoute, routeUnreadable: false }],
      [ids[2]!, { pin: { ...base, mode: 'live', record: 'ok' }, route: undefined, routeUnreadable: true }],
      [ids[3]!, { pin: { ...base, mode: 'shadow', record: 'ok' }, route: liveRoute, routeUnreadable: false }],
    ]);
    const rows = (await json(r, 'GET', '/api/kit/drift')).body['rows'];
    expect(rows.map((x: { sessionId: string; launch?: unknown }) => [x.sessionId, x.launch])).toEqual([
      [ids[0], { state: 'composes' }],
      [ids[1], { state: 'refused', word: 'package-absent:pkg-b' }],
      [ids[2], { state: 'unmeasured' }],
      [ids[3], undefined],
      [ids[4], undefined]]);
  });

  // Kit W3 PR B, review 4587 F4: the route's launch-census glue (`readLaunchCensus`, `launchOf`) end to end. Every row of the
  // drift above advertises only the home census cap, so the launch census was never asked; these advertise `kit-launches-v1` too.
  describe('the launch census (Kit W3 PR B, review 4587 F4)', () => {
    const LIVE = ['acct-a-project-a', 'acct-b-project-a'] as const;
    /** Two sessions of the worker role, each with a live pin that holds and composes, entries `ccrc` and the worker layer's package. */
    const liveRig = async (): Promise<Rig> => {
      const r = await rig({ seeded: true });
      const entries = [{ name: 'ccrc', version: 'builtin', builtin: true }, { name: 'pkg-a@market-a', version: '1.0.0', builtin: false }];
      const pin = { mode: 'live' as const, role: 'worker' as const, digest: kitDigestOf(entries), entries, ccrcVersion: '0123456789ab', at: 9,
        record: 'ok' as const, recordDetail: null };
      const route = encodeKitRoute({ mode: 'live', role: 'worker', digest: pin.digest, entries })!;
      r.fleet.sessions = LIVE.map((id) => session(id, id.slice(0, 6), 'project-a'));
      r.roles.value = { at: 4_000, roles: new Map(LIVE.map((id) => [id, 'worker' as FleetRole])) };
      r.pins.value = new Map<string, KitPinFacts>(LIVE.map((id) => [id, { pin, route, routeUnreadable: false }]));
      r.state.value = { ccdVerbs: [KIT_HOMES_CAP, KIT_LAUNCHES_CAP] };
      return r;
    };
    const rowsOf = async (r: Rig): Promise<Record<string, any>[]> => (await json(r, 'GET', '/api/kit/drift')).body['rows'];

    it('a read census names each live pin\'s own settings file: its state and its foreign hooks, and a foreign hook makes the row differ', async () => {
      const r = await liveRig();
      r.launch.value = ran(JSON.stringify(launchLineOf([launchEntryOf(LIVE[0], [OWN_HOOK_FINGERPRINT, 'f00f00f00f00']), launchEntryOf(LIVE[1], [OWN_HOOK_FINGERPRINT])])));
      const rows = await rowsOf(r);
      expect(r.launchRuns).toBe(1);   // one ask of `kit-launches --all` per drift read, beside the home census
      expect(rows.map((x) => [x.sessionId, x.state, x.launchSettings])).toEqual([
        [LIVE[0], 'differs', { state: 'read', foreignHooks: 1 }],
        [LIVE[1], 'same', { state: 'read', foreignHooks: 0 }]]);
      expect(rows[0]).toMatchObject({ missing: [], extra: [] });   // it differs by the foreign hook alone
    });

    it('a ccd without the launch census (the capability absent) is asked nothing and no row claims a launch file', async () => {
      const r = await liveRig();
      r.state.value = { ccdVerbs: [KIT_HOMES_CAP] };
      const rows = await rowsOf(r);
      expect(r.launchRuns).toBe(0);
      expect(rows).toHaveLength(2);
      for (const row of rows) { expect(row).not.toHaveProperty('launchSettings'); expect(row.state).toBe('same'); }
    });

    it.each([
      ['ccd failed', ran('', { ok: false, stderr: 'ccd: kit-launches: boom' })],
      ['not json', ran('not json')],
      ['empty output', ran('')],
      ['a line that fails the shape check', ran(JSON.stringify({ ...launchLineOf([]), ok: false }))],
    ])('a census that cannot be read (%s) reads unmeasured on every live pin\'s row, never a clean file', async (_name, bad) => {
      const r = await liveRig();
      r.launch.value = bad;
      const rows = await rowsOf(r);
      expect(r.launchRuns).toBe(1);
      expect(rows.map((x) => [x.sessionId, x.state, x.launchSettings])).toEqual(LIVE.map((id) => [id, 'same', { state: 'unmeasured', foreignHooks: 0 }]));
    });

    it('a read census that does not list a live session reads that session unmeasured, and the one it lists as read', async () => {
      const r = await liveRig();
      r.launch.value = ran(JSON.stringify(launchLineOf([launchEntryOf(LIVE[0], [OWN_HOOK_FINGERPRINT])])));
      const rows = await rowsOf(r);
      expect(rows.map((x) => [x.sessionId, x.launchSettings])).toEqual([
        [LIVE[0], { state: 'read', foreignHooks: 0 }],
        [LIVE[1], { state: 'unmeasured', foreignHooks: 0 }]]);
    });
  });

  it('a session whose presence is doubt is still listed: unmeasured is never dropped (rowStanding, D-6908)', async () => {
    const r = await rig({ seeded: true });
    r.fleet.sessions = [session('acct-a-project-a', 'acct-a', 'project-a', 'unknown'), session('acct-b-project-a', 'acct-b', 'project-a', 'dead')];
    expect((await json(r, 'GET', '/api/kit/drift')).body['rows'].map((x: { sessionId: string }) => x.sessionId)).toEqual(['acct-a-project-a']);
  });

  it('the census counts use the drift\'s own measured-home test, which reads parts the seed does not (and the reverse)', async () => {
    const homes = [
      homeOf('acct-a', { parts: { ...READ, skills: 'unreadable' } }),   // the drift cannot measure it (skills); the seed can
      homeOf('acct-e', { parts: { ...READ, agents: 'unreadable' } }),   // likewise (agents)
      homeOf('acct-b'),
      { ...homeOf('acct-c'), state: 'unreadable' as const, detail: 'home-missing' },
      homeOf('acct-d', { parts: { ...READ, marketplaces: 'unreadable' } }),   // the seed cannot measure it; the drift can
    ];
    const r = await rig({ seeded: true, line: { v: 1, verb: 'kit-homes', ok: true, homes } });
    expect((await json(r, 'GET', '/api/kit/drift')).body['census']).toEqual({ homesRead: 2, homesUnread: 3 });
    // the seed's own count of the same line differs: a, b and e read; c and d not
    const fresh = await rig({ line: { v: 1, verb: 'kit-homes', ok: true, homes } });
    expect((await json(fresh, 'GET', '/api/kit/seed')).body['expect']).toMatchObject({ homesRead: 3, homesUnread: 2 });
  });

  it('a role the lane did not decide, or no pass at all, is unmeasured: the role is never guessed', async () => {
    const r = await rig({ seeded: true });
    r.fleet.sessions = [session('acct-a-project-a', 'acct-a', 'project-a'), session('acct-b-project-a', 'acct-b', 'project-a')];
    r.roles.value = roles({ 'acct-a-project-a': 'worker' });
    const partial = (await json(r, 'GET', '/api/kit/drift')).body;
    expect(partial['rows'].map((x: { role: string; state: string; why: string | null }) => [x.role, x.state, x.why]))
      .toEqual([['worker', 'differs', null], ['unmeasured', 'unmeasured', 'role-unmeasured']]);
    r.roles.value = null;
    const none = (await json(r, 'GET', '/api/kit/drift')).body;
    expect(none['rolesAt']).toBeNull();
    expect(none['rows'].map((x: { role: string; why: string }) => [x.role, x.why])).toEqual([['unmeasured', 'role-unmeasured'], ['unmeasured', 'role-unmeasured']]);
  });

  it('an unseeded store reads every row not-seeded, an account the census lacks account-not-in-census, an unread home home-unread', async () => {
    const r = await rig();
    r.fleet.sessions = [session('acct-a-project-a', 'acct-a', 'project-a')];
    r.roles.value = roles({ 'acct-a-project-a': 'worker', 'acct-c-project-a': 'worker', 'acct-d-project-a': 'worker' });
    expect((await json(r, 'GET', '/api/kit/drift')).body['rows'][0]).toMatchObject({ state: 'unmeasured', why: 'not-seeded' });
    applySeed(r.db, seedPlan(), 'actor-seed', 1_000);
    r.fleet.sessions = [session('acct-c-project-a', 'acct-c', 'project-a'), session('acct-d-project-a', 'acct-d', 'project-a')];
    expect((await json(r, 'GET', '/api/kit/drift')).body['rows'].map((x: { why: string }) => x.why)).toEqual(['home-unread', 'account-not-in-census']);
  });

  it('a session whose registry could not read its wrapper reads account-unmeasured with a null account, never account-not-in-census', async () => {
    const r = await rig({ seeded: true });
    const blind = { ...session('acct-a-project-a', '', 'project-a'), unmeasured: ['wrapper'] } as unknown as FleetSession;
    r.fleet.sessions = [blind, session('acct-a-project-b', 'acct-a', 'project-a')];
    r.roles.value = roles({ 'acct-a-project-a': 'worker', 'acct-a-project-b': 'worker' });
    const rows = (await json(r, 'GET', '/api/kit/drift')).body['rows'];
    expect(rows[0]).toMatchObject({ state: 'unmeasured', why: 'account-unmeasured', account: null });
    expect(rows[1]).toMatchObject({ account: 'acct-a', why: null });
  });

  it('a kit the decider refuses (a layer naming a package the store lost) is a row that says why, never an empty kit', async () => {
    const r = await rig({ seeded: true });
    r.db.prepare("INSERT INTO kit_layers (scope, key, packages, updatedAt, updatedBy) VALUES ('project', 'project-a', '[\"pkg-gone@market-a\"]', 1, 'x')").run();
    r.fleet.sessions = [session('acct-a-project-a', 'acct-a', 'project-a')];
    r.roles.value = roles({ 'acct-a-project-a': 'worker' });
    expect((await json(r, 'GET', '/api/kit/drift')).body['rows'][0]).toMatchObject({ state: 'unmeasured', why: 'kit-refused:unknown-package' });
  });

  it('an old ccd answers 503 ccd-too-old and an unreadable census 503 census-unreadable, never rows: []', async () => {
    const r = await rig({ seeded: true });
    r.state.value = { ccdVerbs: ['caps'] };
    const old = await json(r, 'GET', '/api/kit/drift');
    expect(old).toMatchObject({ status: 503, body: { ok: false, error: 'ccd-too-old' } });
    expect(old.body['rows']).toBeUndefined();
    r.state.value = { ccdVerbs: [KIT_HOMES_CAP] };
    for (const bad of [ran('', { ok: false, stderr: 'ccd: kit-homes: boom' }), ran('not json'), ran('')]) {
      r.census.value = bad;
      const res = await json(r, 'GET', '/api/kit/drift');
      expect(res).toMatchObject({ status: 503, body: { ok: false, error: 'census-unreadable' } });
      expect(res.body['rows']).toBeUndefined();
    }
    r.state.value = undefined;
    expect(await json(r, 'GET', '/api/kit/drift')).toMatchObject({ status: 503, body: { error: 'census-unreadable', detail: 'caps-unmeasured' } });
  });

  it('a fleet that has not been listed answers 503 fleet-unmeasured, not an empty fleet', async () => {
    const r = await rig({ seeded: true });
    r.fleet.sessions = null;
    expect(await json(r, 'GET', '/api/kit/drift')).toMatchObject({ status: 503, body: { error: 'fleet-unmeasured' } });
  });

  it('the server refuses the last broadcast rows after an unsuccessful current listing', async () => {
    const home = mkTmp('ccrc-kit-drift-listing-');
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const deps = {
      ...testDeps(home), coord, runCcd: async () => ran(JSON.stringify(CENSUS)),
      fleetState: { connected: true, downSince: null, ccdVerbs: [KIT_HOMES_CAP], rosterFp: null, build: null },
    };
    const bus = new Bus();
    const watcher = new FleetWatcher(deps, bus);
    const prior = [session('acct-a-project-a', 'acct-a', 'project-a')];
    vi.spyOn(watcher, 'currentFleet').mockReturnValue(prior);
    const listing = vi.spyOn(watcher, 'currentFleetListing').mockReturnValue({ sessions: prior, listedAt: 4_000 });
    let app: FastifyInstance | undefined;
    try {
      const liveApp = await buildServer(deps, bus, watcher);
      app = liveApp;
      const get = () => liveApp.inject({ method: 'GET', url: '/api/kit/drift' });
      const read = await get();
      expect(read.statusCode).toBe(200);
      expect(read.json().rows).toMatchObject([{ sessionId: 'acct-a-project-a' }]);
      listing.mockReturnValue(null);
      const failed = await get();
      expect(failed.statusCode).toBe(503);
      expect(failed.json()).toMatchObject({ error: 'fleet-unmeasured' });
      expect(failed.json().rows).toBeUndefined();
    } finally {
      await app?.close();
      await quietWatcher(watcher);
      coord.db.close();
    }
  });

  it('Kit W2: the watcher answers the pins from its tick\'s own records, and the server wires them to the drift rows', async () => {
    const home = mkTmp('ccrc-kit-drift-pins-');
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const deps = {
      ...testDeps(home), coord, runCcd: async () => ran(JSON.stringify(CENSUS)),
      fleetState: { connected: true, downSince: null, ccdVerbs: [KIT_HOMES_CAP], rosterFp: null, build: null },
    };
    const bus = new Bus();
    const watcher = new FleetWatcher(deps, bus);
    // No tick has listed: the pins are unmeasured, never an empty map.
    expect(watcher.currentKitPins()).toBeNull();
    const record = (id: string, extra: object): unknown => ({ id, route: { fields: { kit: 'v1:k' }, unreadable: [] }, ...extra });
    (watcher as unknown as { tickFacts: unknown }).tickFacts = { listedAt: 4_000, limits: {}, panePids: new Map(),
      listing: { ok: true }, records: new Map([['acct-a-project-a', record('acct-a-project-a', { kitPin: 'malformed' })],
        ['acct-b-project-a', record('acct-b-project-a', {})]]) };
    expect([...watcher.currentKitPins()!]).toEqual([['acct-a-project-a', { pin: 'malformed', route: 'v1:k', routeUnreadable: false }]]);
    const prior = [session('acct-a-project-a', 'acct-a', 'project-a'), session('acct-b-project-a', 'acct-b', 'project-a')];
    vi.spyOn(watcher, 'currentFleet').mockReturnValue(prior);
    vi.spyOn(watcher, 'currentFleetListing').mockReturnValue({ sessions: prior, listedAt: 4_000 });
    let app: FastifyInstance | undefined;
    try {
      const liveApp = await buildServer(deps, bus, watcher);
      app = liveApp;
      const rows = (await liveApp.inject({ method: 'GET', url: '/api/kit/drift' })).json().rows;
      expect(rows.map((x: { sessionId: string; pin: unknown }) => [x.sessionId, x.pin])).toEqual([
        ['acct-a-project-a', { state: 'unreadable', detail: 'the pin on the fleet box is not of its grammar', route: 'other' }],
        ['acct-b-project-a', { state: 'none' }]]);
    } finally {
      await app?.close();
      await quietWatcher(watcher);
      coord.db.close();
    }
  });

  it('an unreadable store answers 503 store-unreadable before ccd is asked', async () => {
    const r = await rig({ seeded: true });
    r.db.prepare("UPDATE kit_packages SET kind = 'nope'").run();
    expect(await json(r, 'GET', '/api/kit/drift')).toMatchObject({ status: 503, body: { error: 'store-unreadable' } });
    expect(r.runs).toBe(0);
  });

  it('writes nothing and stores no census: each read asks ccd once', async () => {
    const r = await rig({ seeded: true });
    r.fleet.sessions = [session('acct-a-project-a', 'acct-a', 'project-a')];
    const events = kitEvents(r.db, 10).length;
    await json(r, 'GET', '/api/kit/drift');
    await json(r, 'GET', '/api/kit/drift');
    expect(r.runs).toBe(2);
    expect(kitEvents(r.db, 10)).toHaveLength(events);
  });
});

describe('GET /api/kit/route (Kit W3 PR B: the hand run\'s kit, a box-token read)', () => {
  const routeOf = async (r: Rig, query: string, token: string | null = BOX_TOKEN): Promise<{ status: number; body: Record<string, any> }> => {
    const res = await r.app.inject({ method: 'GET', url: `/api/kit/route${query}`, headers: token === null ? {} : { [MAIL_TOKEN_HEADER]: token } });
    return { status: res.statusCode, body: res.json() as Record<string, any> };
  };

  it('answers the plain role\'s composed kit for the project, asks no account gate and writes nothing', async () => {
    const r = await rig({ seeded: true });
    setLayer(r.db, { scope: 'role', key: 'plain', packages: ['pkg-a@market-a'] }, 'actor-op', 2_000);
    setLayer(r.db, { scope: 'project', key: 'project-a', packages: ['pkg-b@market-a'] }, 'actor-op', 2_001);
    const events = kitEvents(r.db, 10).length;
    const { status, body } = await routeOf(r, '?role=plain&project=project-a');
    expect(status).toBe(200);
    const entries = [{ name: 'ccrc', version: 'builtin', builtin: true }, { name: 'pkg-a@market-a', version: '1.0.0', builtin: false }, { name: 'pkg-b@market-a', version: '2.0.0', builtin: false }];
    expect(body).toEqual({ ok: true, route: encodeKitRoute({ mode: 'live', role: 'plain', digest: kitDigestOf(entries), entries }) });
    expect(r.asks).toEqual([]);
    expect(r.runs).toBe(0);
    expect(kitEvents(r.db, 10)).toHaveLength(events);
  });

  it.each([
    ['no token', null],
    ['a wrong token', 'c'.repeat(64)],
  ] as const)('%s is 401 unauthenticated before anything is read', async (_w, token) => {
    const r = await rig({ seeded: true });
    r.dbWired.value = false;   // a read would answer store-unavailable: the refusal must come first
    expect(await routeOf(r, '?role=plain&project=project-a', token)).toMatchObject({ status: 401, body: { ok: false, error: 'unauthenticated' } });
  });

  it('a server given no box token refuses unauthenticated: it fails shut', async () => {
    const r = await rig({ seeded: true });
    r.token.value = null;
    expect(await routeOf(r, '?role=plain&project=project-a')).toMatchObject({ status: 401, body: { error: 'unauthenticated' } });
  });

  it.each(['worker', 'reviewer', 'overlord', 'coordinator', '', 'nope'])('role %j is 400 bad-role: a hand run is the plain role only', async (role) => {
    const r = await rig({ seeded: true });
    expect(await routeOf(r, `?role=${role}&project=project-a`)).toMatchObject({ status: 400, body: { error: 'bad-role' } });
  });

  it('a project off the registry grammar, or none, is 400 bad-project', async () => {
    const r = await rig({ seeded: true });
    expect(await routeOf(r, '?role=plain&project=..')).toMatchObject({ status: 400, body: { error: 'bad-project' } });
    expect(await routeOf(r, '?role=plain')).toMatchObject({ status: 400, body: { error: 'bad-project' } });
  });

  it('a refused kit answers 409 kit-refused with the decider\'s word; no coordination store 503 store-unavailable', async () => {
    const r = await rig({ seeded: true });
    setSourceTrust(r.db, 'market-a', false, 'actor-op', 1_999);
    setLayer(r.db, { scope: 'role', key: 'plain', packages: ['pkg-a@market-a'] }, 'actor-op', 2_000);
    expect(await routeOf(r, '?role=plain&project=project-a')).toMatchObject({ status: 409, body: { error: 'kit-refused', refusal: 'untrusted-source' } });
    r.dbWired.value = false;
    expect(await routeOf(r, '?role=plain&project=project-a')).toMatchObject({ status: 503, body: { error: 'store-unavailable' } });
  });
});

describe('the doors\' vocabulary and the answer hook', () => {
  it('every kit refusal word answers the status the table gives it', () => {
    for (const [word, status] of Object.entries(KIT_DOOR_REFUSALS)) expect(REFUSAL_STATUS[word as keyof typeof REFUSAL_STATUS], word).toBe(status);
  });

  it('the three reads are masked by the one answer hook, as is every write (a census detail is ccd\'s own words)', () => {
    for (const p of ['/api/kit', '/api/kit/drift', '/api/kit/seed']) {
      expect(MASKED_GET_ROUTES.has(p), p).toBe(true);
      expect(answerMasked('GET', p), p).toBe(true);
    }
    for (const [m, p] of [['POST', '/api/kit/seed'], ['PUT', '/api/kit/layers/:scope/:key'], ['PUT', '/api/kit/sources/:name']] as const) {
      expect(answerMasked(m, p), `${m} ${p}`).toBe(true);
    }
  });
});
