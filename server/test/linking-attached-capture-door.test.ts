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
import { readLinearStore } from '../src/linear/store.js';
import { VisibilityLane } from '../src/linking/visibilityLane.js';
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

const attribute = async (id: string, uuid: string): Promise<AttributionRead> => {
  const known = new Map([[ME.byId, ME.byUuid], [OTHER.byId, OTHER.byUuid]]);
  if (!known.has(id)) return { ok: false, error: 'unknown-sender', detail: 'no registry row' };
  return known.get(id) === uuid ? { ok: true } : { ok: false, error: 'stale-uuid', detail: 'the uuid does not match' };
};

async function boot(over: { seed?: boolean } = {}): Promise<FastifyInstance> {
  if (over.seed !== false) { await seedSlot(ccrcDir, 'a'); await seedSlot(ccrcDir, 'b'); }
  const fx = linearServicesFake({ clock: () => 1_800_000_000_000 });
  const fetch: FetchLike = (_u, init) => {
    const vars = (JSON.parse(init.body) as { variables: { url: string } }).variables;
    const key = init.headers['authorization'] ?? '';
    asked.push(`${key === WS.a.key ? 'a' : 'b'} ${vars.url}`);
    const a = linear(key, vars.url);
    return Promise.resolve(linearAnswer({ ok: a.status < 400, status: a.status, json: async () => a.body }));
  };
  const a = Fastify({ logger: false });
  registerLinkingRoutes(a, {
    coord, by: () => 'device', now: () => 1_800_000_000_000, mailToken: () => TOKEN, attribute,
    readLinearStore: () => readLinearStore(ccrcDir),
    attachedCapture: {
      ccrcDir,
      call: () => ({ ccrcDir, rate: fx.rate, journal: fx.journal, policy: fx.policy, fetch, now: () => 1_800_000_000_000 }),
      mergedUrls: () => urls,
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
    for (const body of [ok({ extra: 1 }), ok({ project: '' }), ok({ urls: [url(9)] }), { ...ME, project: 'project-a' }]) {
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

  it('changes no team link decision: the project keeps no key and the lane decides as it did', async () => {
    app = await boot();
    const before = coord.linkingOf('project-a');
    expect((await capture(app, ok())).statusCode).toBe(200);
    expect(coord.linkingOf('project-a')).toEqual(before);
    // The lane, run over the project after the capture, links nothing from it: the capture is no input of the team link.
    await new VisibilityLane(() => ({ coord, runCcd: async () => ({ ran: true, ok: false, code: 1, stdout: '', stderr: '' }), fleetState: undefined, cfg: { ccrcDir } }) as never)
      .linkTeams(['project-a'], 1_800_000_000_001, { tally: () => new Map(), slug: () => 'owner/repo' });
    expect(coord.linkingOf('project-a').teamKey).toBeNull();
  });
});
