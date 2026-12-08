// Programme limits (2026-12-07 spec §2.3): every review leftover is a follow-up ticket in an existing epic of its
// programme, by default the reviewed run's own, naming the work run its review found it in (`fromRun`).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { rmSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { planStorePort, type PlanStorePort } from '../src/coord/planStore.js';
import { registerPlanRoutes, type PlanRouteOpts } from '../src/coord/planRoutes.js';
import type { GateDecision } from '../src/auth/gate.js';
import type { PlanView } from '../../shared/plan.js';
import { mkTmp } from './tmpHelpers.js';
import { NOT_DESIGNATED_READS } from './otherLanesFixture.js';

const TOKEN = 'k'.repeat(64);
const NO: GateDecision = { allow: false, verdict: 'no-session', reason: 'refused', device: null };
let dir: string;
let coord: CoordStore;
let plan: PlanStorePort;
let app: FastifyInstance;
let runs: Record<string, { program: string; epicId: number | null }>;
let lock: Promise<unknown>;

const serial: PlanRouteOpts['serial'] = (fn) => { const next = lock.then(fn, fn); lock = next.catch(() => undefined); return next; };

beforeEach(async () => {
  dir = mkTmp('ccrc-follow-up-');
  coord = new CoordStore(openCoordDb(path.join(dir, 'coord.db')));
  plan = planStorePort(coord.db);
  runs = {}; lock = Promise.resolve();
  app = Fastify();
  registerPlanRoutes(app, {
    coord, plan, serial, mailToken: () => TOKEN, attribute: async () => ({ ok: true }), otherLaneReads: NOT_DESIGNATED_READS,
    sessionAuth: () => NO, authEnabled: false, readLinearStore: async () => ({ kind: 'unreadable', code: 'ENOENT' }),
    runOfSession: (id) => runs[id] ?? null, now: () => 1_000, runVerdicts: { all: () => new Map() },
  });
  await app.ready();
});
afterEach(async () => { await app.close(); coord.db.close(); rmSync(dir, { recursive: true, force: true }); });

const epic = (key: string, waves: number[], over: Record<string, unknown> = {}) => ({
  key, title: `Epic ${key}`, summary: 's', waves, checkpoints: [{ key: `${key}-c1`, title: 'c', kind: 'acceptance' }], ...over,
});
const send = (url: string, body: unknown, who = 'coord-a') =>
  app.inject({ method: 'POST', url: `${url}?byId=${who}&byUuid=u-${who}`, payload: body as never, headers: { 'x-ccrc-mail-token': TOKEN } });
const put = (body: unknown, who = 'coord-a', slug = 'prog-a') => send(`/api/programmes/${slug}/plan`, body, who);
const add = (body: unknown, who = 'coord-a') => send('/api/programmes/prog-a/plan/tickets', body, who);
const view = (res: { json: () => unknown }): PlanView => (res.json() as { plan: PlanView }).plan;
const errorOf = (res: { json: () => unknown }): string => (res.json() as { error?: string }).error ?? '';
const FIRST = { home: 'project-a', epics: [epic('e1', [1]), epic('e2', [2]), epic('e3', [3])] };

const epicId = (key: string, slug = 'prog-a'): number => plan.planOf(slug).epics.find((e) => e.key === key)!.id;
/** A work run of `slug` at `wave`, attached to a new ticket in its wave's epic. */
const workRun = (wave: number, slug = 'prog-a', claimedBy = 'coord-a'): number => {
  const r = coord.openRun({ program: slug, title: 'W', project: 'project-a', wave, waveOf: null, claimedBy }) as { id: number };
  const att = plan.attachTicketInTx(r.id, { kind: 'new', epicId: epicId(`e${wave}`, slug), project: 'project-a', title: 'W' }, 1_000);
  if (!att.ok) throw new Error(`attach refused: ${att.refused}`);
  return r.id;
};
const reviewRun = (work: number): number =>
  (coord.openRun({ program: 'prog-a', title: 'R', project: 'project-a', wave: 1, waveOf: null, claimedBy: 'coord-a', kind: 'review', reviews: work }) as { id: number }).id;
const ticketIn = (res: { json: () => unknown }, key: string) =>
  view(res).epics.flatMap((e) => e.tickets.map((t) => ({ epic: e.key, ...t }))).find((t) => t.key === key);
const would = () => coord.db.prepare('SELECT door, code, subject FROM programme_limit_would ORDER BY rowid').all();

describe('mode on', () => {
  beforeEach(async () => { coord.setLimitsMode('on', 1); expect((await put(FIRST)).statusCode).toBe(200); });

  it('a follow-up naming fromRun and no epic lands in the run\'s epic, carrying fromRun', async () => {
    const w = workRun(1);
    const res = await add({ kind: 'follow-up', fromRun: w, key: 'f1', title: 'Leftover' });
    expect(res.statusCode, res.body).toBe(200);
    expect(ticketIn(res, 'f1')).toMatchObject({ epic: 'e1', state: 'open' });
    expect(coord.db.prepare('SELECT fromRun FROM plan_tickets WHERE key = ?').get('f1')).toEqual({ fromRun: w });
  });

  it('the plan view names a follow-up\'s fromRun, and a ticket with none carries no fromRun', async () => {
    const w = workRun(1);
    expect((await add({ kind: 'follow-up', fromRun: w, key: 'f1', title: 'Leftover' })).statusCode).toBe(200);
    const res = await add({ kind: 'work', epic: 'e1', key: 't1', title: 'Do it' });
    expect(ticketIn(res, 'f1')).toMatchObject({ fromRun: w });
    expect(ticketIn(res, 't1')).not.toHaveProperty('fromRun');
  });

  it('naming another epic of the programme lands it there', async () => {
    const w = workRun(1);
    const res = await add({ kind: 'follow-up', fromRun: w, epic: 'e2', key: 'f1', title: 'Leftover' });
    expect(res.statusCode, res.body).toBe(200);
    expect(ticketIn(res, 'f1')).toMatchObject({ epic: 'e2' });
  });

  it('with no fromRun it is 400 follow-up-needs-run', async () => {
    const res = await add({ kind: 'follow-up', epic: 'e1', key: 'f1', title: 'Leftover' });
    expect([res.statusCode, errorOf(res)]).toEqual([400, 'follow-up-needs-run']);
    expect(would()).toEqual([{ door: 'ticket-add', code: 'follow-up-needs-run', subject: 'f1' }]);
  });

  it('a review run id is follow-up-needs-run naming the review run', async () => {
    const r = reviewRun(workRun(1));
    const res = await add({ kind: 'follow-up', fromRun: r, key: 'f1', title: 'Leftover' });
    expect([res.statusCode, errorOf(res)]).toEqual([400, 'follow-up-needs-run']);
    expect((res.json() as { detail: string }).detail).toMatch(/review run/);
  });

  it('another programme\'s run is follow-up-needs-run', async () => {
    expect((await put(FIRST, 'coord-b', 'prog-b')).statusCode).toBe(200);
    const other = workRun(1, 'prog-b', 'coord-b');
    const res = await add({ kind: 'follow-up', fromRun: other, epic: 'e1', key: 'f1', title: 'Leftover' });
    expect([res.statusCode, errorOf(res)]).toEqual([400, 'follow-up-needs-run']);
  });

  it('an unknown run is follow-up-needs-run', async () => {
    const res = await add({ kind: 'follow-up', fromRun: 9999, epic: 'e1', key: 'f1', title: 'Leftover' });
    expect([res.statusCode, errorOf(res)]).toEqual([400, 'follow-up-needs-run']);
  });

  it('a closed work run of the same programme is accepted: findings are often filed at landing', async () => {
    const w = workRun(1);
    coord.db.prepare("UPDATE runs SET state = 'done' WHERE id = ?").run(w);
    const res = await add({ kind: 'follow-up', fromRun: w, key: 'f1', title: 'Leftover' });
    expect(res.statusCode, res.body).toBe(200);
  });

  it('a dropped epic is follow-up-epic', async () => {
    const w = workRun(1);
    expect((await send('/api/programmes/prog-a/plan/epics/drop', { epic: 'e3', why: 'not needed' })).statusCode).toBe(200);
    const res = await add({ kind: 'follow-up', fromRun: w, epic: 'e3', key: 'f1', title: 'Leftover' });
    expect([res.statusCode, errorOf(res)]).toEqual([409, 'follow-up-epic']);
  });

  it('an Upkeep epic named by key is follow-up-epic', async () => {
    const w = workRun(1);
    plan.ensureUpkeepEpicInTx('project-a', 1_000);
    const upkeepKey = (coord.db.prepare('SELECT key FROM plan_epics WHERE program IS NULL').get() as { key: string }).key;
    const res = await add({ kind: 'follow-up', fromRun: w, epic: upkeepKey, key: 'f1', title: 'Leftover' });
    expect([res.statusCode, errorOf(res)]).toEqual([409, 'follow-up-epic']);
  });

  it('a done epic takes the follow-up and reads active again', async () => {
    const w = workRun(1);
    coord.db.prepare("UPDATE plan_epics SET state = 'done', doneAt = 5 WHERE key = 'e1' AND program = 'prog-a'").run();
    const res = await add({ kind: 'follow-up', fromRun: w, key: 'f1', title: 'Leftover' });
    expect(res.statusCode, res.body).toBe(200);
    expect(view(res).epics.find((e) => e.key === 'e1')!.state).toBe('active');
    expect(ticketIn(res, 'f1')).toMatchObject({ state: 'open' });
  });

  it('a worker files into its own run\'s epic; another epic is not-plan-owner as today', async () => {
    const w = workRun(1);
    runs['worker-1'] = { program: 'prog-a', epicId: epicId('e1') };
    const own = await add({ kind: 'follow-up', fromRun: w, key: 'f1', title: 'Leftover' }, 'worker-1');
    expect(own.statusCode, own.body).toBe(200);
    const other = await add({ kind: 'follow-up', fromRun: w, epic: 'e2', key: 'f2', title: 'Leftover' }, 'worker-1');
    expect([other.statusCode, errorOf(other)]).toEqual([403, 'not-plan-owner']);
  });

  it('a plan put adding a follow-up with a foreign fromRun is follow-up-needs-run', async () => {
    expect((await put(FIRST, 'coord-b', 'prog-b')).statusCode).toBe(200);
    const other = workRun(1, 'prog-b', 'coord-b');
    const res = await put({ home: 'project-a', epics: [epic('e1', [1], { tickets: [{ key: 'f1', kind: 'follow-up', title: 'L', fromRun: other }] }), epic('e2', [2]), epic('e3', [3])] });
    expect([res.statusCode, errorOf(res)]).toEqual([400, 'follow-up-needs-run']);
  });

  it('a plan put adding a follow-up with no fromRun inside a new epic is follow-up-needs-run', async () => {
    const res = await put({ home: 'project-a', epics: [epic('e1', [1]), epic('e2', [2]), epic('e3', [3]), epic('e4', [4], { tickets: [{ key: 'f1', kind: 'follow-up', title: 'L' }] })] });
    expect([res.statusCode, errorOf(res)]).toEqual([400, 'follow-up-needs-run']);
  });

  it('a plan put adding a follow-up with its own run\'s fromRun is accepted and stores it', async () => {
    const w = workRun(1);
    const res = await put({ home: 'project-a', epics: [epic('e1', [1], { tickets: [{ key: 'f1', kind: 'follow-up', title: 'L', fromRun: w }] }), epic('e2', [2]), epic('e3', [3])] });
    expect(res.statusCode, res.body).toBe(200);
    expect(coord.db.prepare('SELECT fromRun FROM plan_tickets WHERE key = ?').get('f1')).toEqual({ fromRun: w });
  });

  it('a work ticket with no fromRun is accepted unchanged', async () => {
    const res = await add({ kind: 'work', epic: 'e1', key: 't1', title: 'Do it' });
    expect(res.statusCode, res.body).toBe(200);
  });
});

describe('mode shadow', () => {
  it('a follow-up with no fromRun but a named epic is accepted, and a would-row is recorded', async () => {
    expect((await put(FIRST)).statusCode).toBe(200);
    const res = await add({ kind: 'follow-up', epic: 'e1', key: 'f1', title: 'Leftover' });
    expect(res.statusCode, res.body).toBe(200);
    expect(would()).toEqual([{ door: 'ticket-add', code: 'follow-up-needs-run', subject: 'f1' }]);
  });
});

describe('mode off', () => {
  it('nothing is recorded, and a follow-up with fromRun and no epic is still placed in the run\'s epic', async () => {
    coord.setLimitsMode('off', 1);
    expect((await put(FIRST)).statusCode).toBe(200);
    const res = await add({ kind: 'follow-up', epic: 'e1', key: 'f1', title: 'Leftover' });
    expect(res.statusCode, res.body).toBe(200);
    const w = workRun(2);
    const placed = await add({ kind: 'follow-up', fromRun: w, key: 'f2', title: 'Leftover' });
    expect(ticketIn(placed, 'f2')).toMatchObject({ epic: 'e2' });
    expect(would()).toEqual([]);
  });
});
