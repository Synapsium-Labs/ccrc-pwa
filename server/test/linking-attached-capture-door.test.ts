// Linear-hierarchy wave 8 (the one attached-issues capture, #3123): `POST /api/linking/attached-capture`, the coordinator's
// one-shot door. A box-token lane: the token, the body, the registry's attribution, then ownership (the caller coordinates the
// named programme, and that programme is homed in the named project), then the once-only record, then the capture through
// `runCcrcOp`, scrubbed before it is stored or answered. Linear is faked at `callLinear`'s FetchLike; nothing reaches a network.
// The routes are registered on a bare app, so the door's own wiring is what is under test. Neutral data throughout.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerLinkingRoutes } from '../src/linking/routes.js';
import { ATTACHED_CAPTURE_FILE, captureProjectKey } from '../src/linking/attachedCaptureStore.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { AttributionRead } from '../src/coord/openRun.js';
import type { FetchLike } from '../src/linear/client.js';
import { LINEAR_LANE_CALLS_PER_HOUR, LINEAR_RESTART_SHARE, type LinearRateService } from '../src/linear/rate.js';
import { routableSlots, type LinearRouteSlot } from '../src/linear/route.js';
import { readLinearStore } from '../src/linear/store.js';
import { linearServicesFake } from './linearServicesFake.js';
import { linearAnswer } from './linearFetchFake.js';
import { seedSlot, WS } from './linearProxyRig.js';
import { mkTmp } from './tmpHelpers.js';

const TOKEN = 'f'.repeat(64);
const ME = { byId: 'project-a-calm-mesa', byUuid: 'u-project-a-calm-mesa' };
const OTHER = { byId: 'project-a-quiet-fern', byUuid: 'u-project-a-quiet-fern' };
const url = (n: number): string => `https://github.com/owner/repo/pull/${n}`;
const issueId = (n: number): string => `00000000-0006-4000-8000-${String(n).padStart(12, '0')}`;
const answerOf = (nodes: unknown[]) => ({ data: { attachmentsForURL: { nodes } } });
const node = (n: number, team: string) => ({ issue: { id: issueId(n), identifier: `${team}-${n}`, team: { key: team } } });

let home: string;
let ccrcDir: string;
let coord: CoordStore;
let app: FastifyInstance | undefined;
let asked: string[];
let linear: (key: string, u: string) => { status: number; body: unknown };
let urls: readonly string[] | null;
/** The door's clock and the one rate service's: a case moves it past a wait. */
let clock: number;
/** The one rate service the door's capture spends, as `boot` built it. */
let rate: LinearRateService;
/** Runs when the door reads the sweep's URLs: after the once-only read, before the grant and the exclusive create. */
let beforeReserve: () => void;

const attribute = async (id: string, uuid: string): Promise<AttributionRead> => {
  const known = new Map([[ME.byId, ME.byUuid], [OTHER.byId, OTHER.byUuid]]);
  if (!known.has(id)) return { ok: false, error: 'unknown-sender', detail: 'no registry row' };
  return known.get(id) === uuid ? { ok: true } : { ok: false, error: 'stale-uuid', detail: 'the uuid does not match' };
};

async function boot(over: { seed?: boolean } = {}): Promise<FastifyInstance> {
  if (over.seed !== false) { await seedSlot(ccrcDir, 'a'); await seedSlot(ccrcDir, 'b'); }
  const fx = linearServicesFake({ clock: () => clock });
  rate = fx.rate;
  const fetch: FetchLike = (_u, init) => {
    const vars = (JSON.parse(init.body) as { variables: { url: string } }).variables;
    const key = init.headers['authorization'] ?? '';
    asked.push(`${key === WS.a.key ? 'a' : 'b'} ${vars.url}`);
    const a = linear(key, vars.url);
    return Promise.resolve(linearAnswer({ ok: a.status < 400, status: a.status, json: async () => a.body }));
  };
  const a = Fastify({ logger: false });
  registerLinkingRoutes(a, {
    coord, by: () => 'device', now: () => clock, mailToken: () => TOKEN, attribute,
    readLinearStore: () => readLinearStore(ccrcDir),
    attachedCapture: {
      ccrcDir,
      call: () => ({ ccrcDir, rate: fx.rate, journal: fx.journal, policy: fx.policy, fetch, now: () => clock }),
      mergedUrls: () => { beforeReserve(); return urls; },
    },
  });
  await a.ready();
  return a;
}

const capture = (a: FastifyInstance, body: Record<string, unknown>, token: string | null = TOKEN) =>
  a.inject({ method: 'POST', url: '/api/linking/attached-capture', payload: body as never, headers: token === null ? {} : { 'x-ccrc-mail-token': token } });
const ok = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ ...ME, project: 'project-a', programme: 'prog-a', ...over });

beforeEach(() => {
  home = mkTmp('ccrc-attached-capture-door-');
  ccrcDir = path.join(home, '.ccrc');
  coord = new CoordStore(openCoordDb(path.join(ccrcDir, 'coord.db')));
  coord.openRun({ program: 'prog-a', title: 'PROG-A', project: 'project-a', homeProject: 'project-a', wave: 1, waveOf: null, claimedBy: ME.byId });
  coord.openRun({ program: 'prog-b', title: 'PROG-B', project: 'project-b', homeProject: 'project-b', wave: 1, waveOf: null, claimedBy: OTHER.byId });
  coord.recordLinkingReading('project-a', { state: 'measured', visibility: 'public', slug: 'owner/repo', template: 'absent', at: 1 });
  asked = [];
  urls = [url(1), url(2)];
  linear = (key) => ({ status: 200, body: answerOf(key === WS.a.key ? [node(1, 'AAA')] : [node(5, 'BBB')]) });
  clock = 1_800_000_000_000;
  beforeReserve = () => {};
});

afterEach(async () => {
  if (app) await app.close();
  app = undefined;
  coord.db.close();
  rmSync(home, { recursive: true, force: true });
});

const stored = (): Record<string, unknown> | null => {
  const f = path.join(ccrcDir, ATTACHED_CAPTURE_FILE);
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as Record<string, unknown> : null;
};
/** Every real value the rig can put in front of the door, the project's name and the taker's session name included. */
const REAL = [WS.a.id, WS.b.id, WS.a.urlKey, WS.b.urlKey, WS.a.key, WS.b.key, 'AAA', 'BBB', issueId(1), issueId(5), 'AAA-1', 'BBB-5',
  'project-a', ME.byId, ME.byUuid];
const STAND_IN_URLS = ['https://github.com/owner-1/repo-1/pull/1', 'https://github.com/owner-1/repo-1/pull/2'];

describe('POST /api/linking/attached-capture', () => {
  it('takes the capture once: every slot, every URL, scrubbed in the answer and in the stored record', async () => {
    const warn = vi.spyOn(console, 'warn');
    app = await boot();
    const res = await capture(app, ok());
    expect(res.statusCode, res.body).toBe(200);
    expect(asked.sort()).toEqual([`a ${url(1)}`, `a ${url(2)}`, `b ${url(1)}`, `b ${url(2)}`]);
    const body = res.json();
    expect(body.stored).toBe(true);
    // The project and the taker are stand-ins too: the capture becomes a fixture of a public repository.
    expect(body.capture).toMatchObject({ project: 'project-1', at: 1_800_000_000_000, by: 'session-1', urls: [url(1), url(2)] });
    expect(body.capture.slots).toHaveLength(2);
    expect(body.capture.slots[0].calls[0]).toMatchObject({ url: url(1), ok: true, nodes: [{ issueId: 'issue-1', identifier: 'TEAM-A-1', teamKey: 'TEAM-A' }] });
    for (const v of REAL) expect(res.body, v).not.toContain(v);
    const s = stored();
    // The record keeps the project only as the digest the once-only rule compares, never its name.
    expect(s).toEqual({ state: 'taken', at: 1_800_000_000_000, projectKey: captureProjectKey('project-a'), capture: body.capture });
    for (const v of REAL) expect(JSON.stringify(s), v).not.toContain(v);
    // Nothing unscrubbed reaches a log line either.
    for (const call of warn.mock.calls) for (const v of REAL) expect(String(call[0]), v).not.toContain(v);
    warn.mockRestore();
  });

  it('a second call is refused capture-taken, names when and by whom, carries the stored capture, and asks Linear nothing', async () => {
    app = await boot();
    const first = await capture(app, ok());
    asked = [];
    const res = await capture(app, ok());
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ ok: false, error: 'capture-taken', at: 1_800_000_000_000, by: 'session-1', capture: first.json().capture });
    expect(asked).toEqual([]);
  });

  it('a coordinator of another project is refused capture-taken without the stored capture', async () => {
    app = await boot();
    expect((await capture(app, ok())).statusCode).toBe(200);
    asked = [];
    const res = await capture(app, { ...OTHER, project: 'project-b', programme: 'prog-b' });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ ok: false, error: 'capture-taken', at: 1_800_000_000_000, by: 'session-1' });
    expect(asked).toEqual([]);
  });

  it('URLs stay real only for a repository MEASURED public: an operator override of public does not count', async () => {
    // project-b: never measured, overridden public. Its mode reads public, and its URLs still get stand-ins.
    coord.setLinking('project-b', { teamKey: null, override: 'public' }, 'device', 1);
    expect(coord.linkingOf('project-b').mode).toBe('public');
    app = await boot();
    const res = await capture(app, { ...OTHER, project: 'project-b', programme: 'prog-b' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().capture.urls).toEqual(STAND_IN_URLS);
    expect(res.body).not.toContain('owner/repo');
  });

  it('a repository measured private with an override of public gets stand-ins too', async () => {
    coord.recordLinkingReading('project-a', { state: 'measured', visibility: 'private', slug: 'owner/repo', template: 'absent', at: 2 });
    coord.setLinking('project-a', { teamKey: null, override: 'public' }, 'device', 3);
    expect(coord.linkingOf('project-a').mode).toBe('public');
    app = await boot();
    const res = await capture(app, ok());
    expect(res.json().capture.urls).toEqual(STAND_IN_URLS);
  });

  it('the linking reading is read before the record is created: a read that throws refuses unavailable and uses up nothing', async () => {
    app = await boot();
    const spy = vi.spyOn(coord, 'linkingOf').mockImplementation(() => { throw new Error('the database is locked'); });
    const res = await capture(app, ok());
    expect(res.statusCode).toBe(503);
    expect(res.json().error).toBe('unavailable');
    expect(asked).toEqual([]);
    expect(stored()).toBeNull();
    spy.mockRestore();
    expect((await capture(app, ok())).statusCode).toBe(200);
  });

  it('an ownership read that throws is run-unreadable, and its detail says the read failed, not that the caller is no coordinator', async () => {
    app = await boot();
    const spy = vi.spyOn(coord, 'claimsProgramme').mockImplementation(() => { throw new Error('the database is locked'); });
    const res = await capture(app, ok());
    spy.mockRestore();
    expect(res.json()).toMatchObject({ ok: false, error: 'run-unreadable' });
    expect(res.json().detail).not.toMatch(/does not coordinate/);
    expect(res.json().detail).toMatch(/could not be read/);
    expect(stored()).toBeNull();
    // A caller who really does not coordinate it is still told so.
    expect((await capture(app, ok({ ...OTHER }))).json().detail).toMatch(/does not coordinate/);
  });

  it('a capture whose every call failed is still taken, each call keeping its own failure word', async () => {
    linear = (key) => (key === WS.a.key ? { status: 403, body: { errors: [] } } : { status: 200, body: { data: {} } });
    app = await boot();
    const res = await capture(app, ok());
    expect(res.statusCode, res.body).toBe(200);
    const words = res.json().capture.slots.map((s: { calls: Array<{ word?: string }> }) => s.calls.map((c) => c.word));
    expect(words).toEqual([['linear-forbidden', 'linear-forbidden'], ['malformed', 'malformed']]);
    expect((await capture(app, ok())).json().error).toBe('capture-taken');
  });

  it('a record still being taken (or one a crash left half-written) refuses capture-taken with no capture', async () => {
    writeFileSync(path.join(ccrcDir, ATTACHED_CAPTURE_FILE), JSON.stringify({ state: 'taking', at: 7, projectKey: captureProjectKey('project-a') }));
    app = await boot();
    const res = await capture(app, ok());
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ ok: false, error: 'capture-taken', at: 7, by: 'session-1' });
    expect(asked).toEqual([]);
  });

  it('a record it cannot read refuses unavailable and asks nothing: it never takes a second capture over it', async () => {
    writeFileSync(path.join(ccrcDir, ATTACHED_CAPTURE_FILE), '{torn');
    app = await boot();
    const res = await capture(app, ok());
    expect(res.statusCode).toBe(503);
    expect(res.json().error).toBe('unavailable');
    expect(asked).toEqual([]);
  });

  it('refuses a caller without the box token, or with the wrong one', async () => {
    app = await boot();
    expect((await capture(app, ok(), null)).json().error).toBe('unauthenticated');
    expect((await capture(app, ok(), 'e'.repeat(64))).json().error).toBe('unauthenticated');
    expect(asked).toEqual([]);
    expect(stored()).toBeNull();
  });

  it('refuses a stale uuid with the attribution check\'s own word', async () => {
    app = await boot();
    const res = await capture(app, ok({ byUuid: 'u-somebody-else' }));
    expect(res.json().error).toBe('stale-uuid');
    expect(stored()).toBeNull();
  });

  it('refuses a caller who does not coordinate the programme, and a programme homed in another project', async () => {
    app = await boot();
    expect((await capture(app, ok({ ...OTHER }))).json().error).toBe('not-your-programme');
    expect((await capture(app, ok({ ...OTHER, programme: 'prog-b' }))).json().error).toBe('not-your-programme');
    expect((await capture(app, ok({ programme: 'prog-none' }))).json().error).toBe('not-your-programme');
    expect(asked).toEqual([]);
    expect(stored()).toBeNull();
  });

  it('refuses a body outside its closed shape', async () => {
    app = await boot();
    // A name with a dot is outside the linking doors' identity grammar (review 5767's A4): the shape refuses it, not attribution.
    for (const body of [ok({ extra: 1 }), ok({ project: '' }), ok({ urls: [url(9)] }), { ...ME, project: 'project-a' }, ok({ byId: `${ME.byId}.x` })]) {
      expect((await capture(app, body)).json().error).toBe('bad-request');
    }
  });

  it('with no URL the sweep read, or no routable slot, or no Linear store, refuses before asking and takes nothing', async () => {
    urls = [];
    app = await boot({ seed: false });
    expect((await capture(app, ok())).json().error).toBe('no-urls');
    urls = null;
    expect((await capture(app, ok())).json().error).toBe('no-urls');
    urls = [url(1)];
    expect((await capture(app, ok())).json().error).toBe('not-configured');
    expect(asked).toEqual([]);
    expect(stored()).toBeNull();
    // Once a slot is connected, the same caller still has its one capture.
    await seedSlot(ccrcDir, 'a');
    expect((await capture(app, ok())).statusCode).toBe(200);
  });

  it('a private repository\'s URLs are stand-ins in the answer', async () => {
    coord.recordLinkingReading('project-a', { state: 'measured', visibility: 'private', slug: 'owner/repo', template: 'absent', at: 2 });
    app = await boot();
    const res = await capture(app, ok());
    expect(res.json().capture.urls).toEqual(STAND_IN_URLS);
  });

  // Review 5767's F1: this case pins what the door writes, and only that. That the capture is no input of the team link is
  // pinned where a wiring would show: the off guard (`linking-attached-off.test.ts`, red on a real wiring) and the reach pin
  // (`linking-attached-capture-reach.test.ts`: no capture file names the tally or its answer, and nothing but the door calls it).
  it('writes no linking row: the project\'s reading, key, override and mode are as they were', async () => {
    app = await boot();
    const before = coord.linkingOf('project-a');
    expect((await capture(app, ok())).statusCode).toBe(200);
    expect(coord.linkingOf('project-a')).toEqual(before);
  });

  /** A workspace's routable slot ref, as the capture asks the one rate service with it. */
  const slotRef = async (w: 'a' | 'b'): Promise<LinearRouteSlot['ref']> => {
    const store = await readLinearStore(ccrcDir);
    if (store.kind !== 'listed') throw new Error('the Linear store was not listed');
    const slot = routableSlots(store).find((s) => s.workspaceId === WS[w].id);
    if (slot === undefined) throw new Error(`no routable slot for workspace ${w}`);
    return slot.ref;
  };
  /** The sync lane of a slot after a restart: a quarter of its hour. The capture's asks ride it (`attachmentsAsk`). */
  const SYNC = LINEAR_LANE_CALLS_PER_HOUR.sync * LINEAR_RESTART_SHARE;

  // Review 5767's A5: the capture's calls are granted, every slot's at once, before the record is created. A slot Linear closed,
  // or one whose lane is short of the calls, refuses rate-limited and creates nothing, so the one capture is never spent on
  // answers the share refused. This case reds when the record is created before the grant.
  it('a slot Linear closed refuses rate-limited before the record is created: nothing is taken, and a later call takes it', async () => {
    app = await boot();
    const t = rate.take({ lane: 'sync', slot: await slotRef('a'), calls: 1 });
    if (!t.ok) throw new Error('the take was refused');
    rate.settle(t.grant, { spent: 1, closeForS: 120 });
    const res = await capture(app, ok());
    expect(res.statusCode).toBe(429);
    expect(res.json()).toMatchObject({ ok: false, error: 'rate-limited', retryAfterS: 120 });
    expect(asked).toEqual([]);
    expect(stored()).toBeNull();
    // The other slot's calls were given back: its lane is whole.
    expect(rate.take({ lane: 'sync', slot: await slotRef('b'), calls: SYNC }).ok).toBe(true);
    clock += 120_000;
    expect((await capture(app, ok())).statusCode).toBe(200);
  });

  it('a lane short of the calls the capture needs refuses rate-limited and creates nothing; the slots that were granted get theirs back', async () => {
    app = await boot();
    // Slot b keeps one call of its lane; the capture needs two (two URLs).
    expect(rate.take({ lane: 'sync', slot: await slotRef('b'), calls: SYNC - 1 }).ok).toBe(true);
    const res = await capture(app, ok());
    expect(res.statusCode).toBe(429);
    expect(res.json()).toMatchObject({ ok: false, error: 'rate-limited' });
    expect(asked).toEqual([]);
    expect(stored()).toBeNull();
    expect(rate.take({ lane: 'sync', slot: await slotRef('a'), calls: SYNC }).ok).toBe(true);
  });

  // Review 5770's F6: a throw from a later slot's hold must not keep an earlier slot's grant. The case reds when the holds already
  // taken are not given back on the throw (by `holdCapture` itself: the throw leaves the door no list to release).
  it('a hold that throws on the second slot gives the first slot\'s grant back, and creates nothing', async () => {
    app = await boot();
    const real = rate.hold.bind(rate);
    let n = 0;
    vi.spyOn(rate, 'hold').mockImplementation((ask) => {
      n += 1;
      if (n === 2) throw new Error('the hold failed');
      return real(ask);
    });
    const res = await capture(app, ok());
    expect(res.statusCode).toBe(500);
    expect(n).toBe(2);
    expect(asked).toEqual([]);
    expect(stored()).toBeNull();
    vi.restoreAllMocks();
    // Both lanes are whole: the first slot's held calls came back.
    expect(rate.take({ lane: 'sync', slot: await slotRef('a'), calls: SYNC }).ok).toBe(true);
    expect(rate.take({ lane: 'sync', slot: await slotRef('b'), calls: SYNC }).ok).toBe(true);
  });

  it('a granted slot\'s calls are its own: another caller spending the rest of the lane mid-capture refuses none of them', async () => {
    app = await boot();
    const a = await slotRef('a');
    const inner = linear;
    let drained = 0;
    linear = (key, u) => {
      // At slot a's first call, another caller spends every call left in slot a's lane, one at a time until the lane refuses.
      if (key === WS.a.key && drained === 0) while (drained < SYNC && rate.take({ lane: 'sync', slot: a, calls: 1 }).ok) drained += 1;
      return inner(key, u);
    };
    const res = await capture(app, ok());
    expect(res.statusCode, res.body).toBe(200);
    expect(drained).toBeGreaterThan(0);
    expect(asked.sort()).toEqual([`a ${url(1)}`, `a ${url(2)}`, `b ${url(1)}`, `b ${url(2)}`]);
    expect(res.json().capture.slots.every((s: { calls: Array<{ ok: boolean }> }) => s.calls.every((c) => c.ok))).toBe(true);
  });

  // Review 5767's A3: the race after the exclusive create is decided by the once-only rule, and a caller of the same project gets
  // the stored capture from it, as it would one call later.
  it('a race lost at the exclusive create is capture-taken, with the stored capture for a caller of the same project', async () => {
    const won = { project: 'project-1', at: 9, by: 'session-1', urls: [url(1)], slots: [] };
    // The winner's record lands between this call's once-only read and its create.
    beforeReserve = () => writeFileSync(path.join(ccrcDir, ATTACHED_CAPTURE_FILE),
      JSON.stringify({ state: 'taken', at: 9, projectKey: captureProjectKey('project-a'), capture: won }));
    app = await boot();
    const res = await capture(app, ok());
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ ok: false, error: 'capture-taken', at: 9, by: 'session-1', capture: won });
    expect(asked).toEqual([]);
  });

  it('a race lost to a capture of another project is capture-taken without it', async () => {
    beforeReserve = () => writeFileSync(path.join(ccrcDir, ATTACHED_CAPTURE_FILE),
      JSON.stringify({ state: 'taken', at: 9, projectKey: captureProjectKey('project-b'), capture: { project: 'project-1', at: 9, by: 'session-1', urls: [], slots: [] } }));
    app = await boot();
    const res = await capture(app, ok());
    expect(res.json()).toEqual({ ok: false, error: 'capture-taken', at: 9, by: 'session-1' });
  });
});
