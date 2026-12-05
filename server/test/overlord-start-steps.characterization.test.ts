// Overlord auto-start PR 2, Task 1: a characterization of the create's steps, written BEFORE they move out of
// `coord/overlordRoutes.ts` into `overlordStartSteps.ts` (CLAUDE.md: "Characterization tests first when moving code").
// It drives the REAL routes (`registerOverlordRoutes`) over a real `CoordStore`, with ONE ordered event log shared by a
// recording fake body, a fake host and wrappers over the store's three create-side writers, so it pins today's inputs and
// outputs: the designate door's call order, each failure's answer and drain, a foreign marker's item, `prompted: false`,
// the pending deadline, and rebind's forced stop before the pending row. It must stay green across the move unchanged.
import { describe, it, expect, afterEach, afterAll, beforeAll } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import {
  registerOverlordRoutes,
  type BodyAnswer, type CreateAnswer, type KeepAwakeAnswer, type OverlordBody, type OverlordRouteDeps, type StopAnswer,
} from '../src/coord/overlordRoutes.js';
import { DESIGNATE_LANES } from '../src/coord/overlordDesignation.js';
import type { AuthorityAppender } from '../src/coord/overlordDesignationStore.js';
import type { AuthorityAppend } from '../src/coord/overlordAuthorityJournal.js';
import type { AccountGate } from '../src/accounts/gate.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import type { DeliverResult } from '../src/continuity/sessionHost.js';
import { DESIGNATE_CCD_WORDS } from '../../shared/overlord-designation.js';
import { STATE_DEADLINE_S } from '../../shared/continuity.js';
import { fakeTime } from './fakeTime.js';
import { ROSTER, limit } from './sim/designationSets.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

let template = '';
const opened: DatabaseSync[] = [];
const apps: FastifyInstance[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-overlord-steps-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close();
  for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } }
});
afterAll(() => removeTmpFixtures());

const PAYLOAD = { model: 'opus', accountPools: { pools: ['pool-a', 'pool-b'], untagged: false } };
const GEN = '11111111-2222-3333-4444-555555555555';
/** A retire's actor as the door mints it: the gate's actor through the identity port. */
const OPERATOR = attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) })
  .operator(gateActorOf('device-a', 'abcdef0123456789'));
const PROMPT = 'overlord-first-prompt';
const HEALTHY = Object.fromEntries(
  ['lane-a', 'lane-b', 'lane-c', 'lane-d', 'lane-pay'].map((id) => [id, limit()]).concat([['lane-off', limit({ disabled: true })]]));
/** The pending deadline today: the three states a healthy first start passes through, read from the constants, never copied. */
const PENDING_MS = (STATE_DEADLINE_S.clearing + STATE_DEADLINE_S.carded + STATE_DEADLINE_S.probing) * 1000;
const ANSWER = {
  kind: 'answer', answer: { side: 'set:pool-a', verdict: 'serve', poolSide: 'account', poolState: 'untagged', crossing: 'none', account: 'lane-a' },
} as const;

// ── the fakes: one ordered event log for the body, the host and the store's create-side writers ──────────────────────────

class FakeBody implements OverlordBody {
  readonly events: string[] = [];
  readonly calls: { op: string; id?: string; extra?: unknown }[] = [];
  projectAnswer: BodyAnswer = { ok: true };
  createAnswer: (id: string) => CreateAnswer = () => ({ ok: true, generation: GEN });
  setAnswer: BodyAnswer = { ok: true };
  keepAwakeAnswer: (state: 'on' | 'off') => KeepAwakeAnswer = () => ({ ok: true, foreign: [] });
  stopAnswer: (id: string) => StopAnswer = () => ({ ok: true, absent: false });
  private note(op: string, id?: string, extra?: unknown): void { this.events.push(op); this.calls.push({ op, id, extra }); }
  async ensureProject() { this.note('ensureProject'); return this.projectAnswer; }
  async create(slug: string, id: string, wrapper: string, route: Record<string, string | undefined>) {
    this.note('create', id, { slug, wrapper, route });
    return this.createAnswer(id);
  }
  async writeSet(id: string, set: { poolset: string; acctorder: string }) { this.note('writeSet', id, set); return this.setAnswer; }
  async clearProfile(id: string) { this.note('clearProfile', id); return { ok: true } as const; }
  async writeClass(id: string, cls: string) { this.note('writeClass', id, cls); return { ok: true } as const; }
  async poolAnswer(id: string) { this.note('poolAnswer', id); return ANSWER; }
  async keepAwake(id: string, state: 'on' | 'off') { this.note(`keepAwake-${state}`, id); return this.keepAwakeAnswer(state); }
  async ensure(id: string) { this.note('ensure', id); return { ok: true } as const; }
  async stop(id: string) { this.note('stop', id); return this.stopAnswer(id); }
  idsOf(op: string): (string | undefined)[] { return this.calls.filter((c) => c.op === op).map((c) => c.id); }
}

const journal: AuthorityAppender = {
  appendInTx: (): AuthorityAppend => ({ ok: true, kind: 'appended', record: {} } as unknown as AuthorityAppend),
};

interface Rig {
  app: FastifyInstance; db: DatabaseSync; coord: CoordStore; body: FakeBody; events: string[];
  host: { answer: DeliverResult; readonly delivered: string[] }; time: ReturnType<typeof fakeTime>;
  /** The `owes` argument (the fourth) of each `failPending` call. */
  failOwes: boolean[];
  oldId: string;
}

async function rig(opts: { bound?: boolean } = {}): Promise<Rig> {
  const dir = path.join(mkTmp('ccrc-overlord-steps-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  const coord = new CoordStore(db);
  for (const lane of DESIGNATE_LANES) coord.setLaneArm(lane, 'live', 1);
  const body = new FakeBody();
  const events = body.events;
  const time = fakeTime();
  const failOwes: boolean[] = [];
  const realDesignate = coord.designatePending.bind(coord);
  coord.designatePending = (...a) => { events.push('designatePending'); return realDesignate(...a); };
  const realRebind = coord.rebindPending.bind(coord);
  coord.rebindPending = (...a) => { events.push('rebindPending'); return realRebind(...a); };
  const realBind = coord.bindPendingGeneration.bind(coord);
  coord.bindPendingGeneration = (...a) => { events.push('bindPendingGeneration'); return realBind(...a); };
  const realFail = coord.failPending.bind(coord);
  coord.failPending = (...a) => { failOwes.push(a[3] as boolean); events.push('failPending'); return realFail(...a); };
  const host = {
    answer: { kind: 'sent' } as DeliverResult, delivered: [] as string[],
    async deliver(id: string, prompt: string): Promise<DeliverResult> { events.push(`deliver:${prompt}`); host.delivered.push(`${id}:${prompt}`); return host.answer; },
  };
  const gate = (() => ({ pass: true, actor: gateActorOf('device-a', 'abcdef0123456789'), sessionIdHash: 'abcdef0123456789' })) as unknown as AccountGate;
  let tail: Promise<unknown> = Promise.resolve();
  const serial: OverlordRouteDeps['serial'] = (fn) => { const run = tail.then(fn, fn); tail = run.catch(() => undefined); return run; };
  const app = Fastify({ logger: false });
  registerOverlordRoutes(app, {
    gate, identity: attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) }),
    serial, coord, journal, body, host: host as unknown as OverlordRouteDeps['host'],
    clock: time.ports.clock, entropy: time.ports.entropy, dec: () => null,
    facts: {
      ccdWords: () => [...DESIGNATE_CCD_WORDS], serverWords: ['continuity-v1'], builds: () => 'agreed', roster: () => ROSTER,
      limits: async () => HEALTHY, shares: async () => ({ kind: 'absent' }), authority: () => ({ kind: 'coherent' }),
      oldBody: async () => 'dead',
    },
  });
  await app.ready();
  apps.push(app);
  const r: Rig = { app, db, coord, body, events, host, time, failOwes, oldId: '' };
  if (opts.bound === true) {
    const made = await post(r);
    expect(made.statusCode).toBe(200);
    r.oldId = made.json().sessionId as string;
    expect(coord.goLive(journal, r.oldId, GEN, time.ports.clock.wall())).toMatchObject({ ok: true, changed: true });
    events.length = 0; body.calls.length = 0; host.delivered.length = 0; failOwes.length = 0;
  }
  return r;
}

const post = (r: Rig) => r.app.inject({ method: 'POST', url: '/api/overlord/designate', payload: PAYLOAD });
const rebind = (r: Rig, payload: object) => r.app.inject({ method: 'POST', url: '/api/overlord/rebind', payload });
const view = (r: Rig) => { const x = r.coord.designationRead(); return x.kind === 'unmeasured' ? null : x.row; };
const items = (r: Rig): { title: string; why: string }[] => r.db.prepare('SELECT title, why FROM operator_items').all() as { title: string; why: string }[];

// ── the designate door's steps ────────────────────────────────────────────────────────────────────────────────────────

describe('designate: the create steps in today\'s order, with today\'s inputs', () => {
  it('runs poolAnswer, designatePending, ensureProject, create, bindPendingGeneration, writeSet, keepAwake on, the first prompt', async () => {
    const r = await rig();
    const res = await post(r);
    expect(res.statusCode).toBe(200);
    expect(r.events).toEqual([
      'poolAnswer', 'designatePending', 'ensureProject', 'create', 'bindPendingGeneration', 'writeSet', 'keepAwake-on', `deliver:${PROMPT}`,
    ]);
    const id = res.json().sessionId as string;
    expect(id).toMatch(/^overlord-[0-9a-f]{8}$/);
    for (const op of ['poolAnswer', 'create', 'writeSet', 'keepAwake-on']) expect(r.body.idsOf(op), op).toEqual([id]);
    expect(r.host.delivered).toEqual([`${id}:${PROMPT}`]);
  });

  it('the create carries the route fields class, profile and profiledigest, and the set goes in its own write', async () => {
    const r = await rig();
    const res = await post(r);
    const id = res.json().sessionId as string;
    const create = r.body.calls.find((c) => c.op === 'create')!;
    const extra = create.extra as { slug: string; wrapper: string; route: Record<string, string> };
    expect(extra.slug).toBe(id.replace(/^overlord-/, ''));
    expect(extra.wrapper).toBe('lane-a');
    expect(Object.keys(extra.route).sort()).toEqual(['class', 'profile', 'profiledigest']);
    expect(extra.route).toMatchObject({ class: 'opus', profile: 'overlord', profiledigest: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(r.body.calls.find((c) => c.op === 'writeSet')!.extra).toEqual({ poolset: 'pool-a,pool-b', acctorder: 'lane-a,lane-c,lane-b' });
  });

  it('the answer shape, the bound generation and the pending deadline (the three states, from the constants)', async () => {
    const r = await rig();
    const at = r.time.ports.clock.wall();
    const res = await post(r);
    const j = res.json();
    expect(Object.keys(j).sort()).toEqual(['awake', 'deadlineAt', 'ok', 'prompted', 'sessionId', 'state', 'warnings']);
    expect(j).toMatchObject({ ok: true, state: 'pending', awake: true, prompted: true, warnings: [] });
    expect(PENDING_MS).toBeGreaterThan(0);
    expect(j.deadlineAt - at).toBe(PENDING_MS);
    expect(view(r)!.pending).toMatchObject({ sessionId: j.sessionId, kind: 'designate', generation: GEN, deadlineAt: at + PENDING_MS });
  });
});

describe('designate: each failure after the row answers 502 fleetFailed, ends the attempt and drains what may exist', () => {
  const failed = async (r: Rig) => {
    const res = await post(r);
    expect(res.statusCode).toBe(502);
    const j = res.json();
    expect(Object.keys(j).sort()).toEqual(['detail', 'error', 'ok', 'sessionId']);
    expect(j).toMatchObject({ ok: false, error: 'fleetFailed' });
    const row = view(r)!;
    expect(row.pending).toBeNull();
    expect(row.lastAttempt).toMatchObject({ outcome: 'create-failed', sessionId: j.sessionId });
    expect(r.host.delivered).toEqual([]);
    return { id: j.sessionId as string, detail: j.detail as string, row };
  };

  it('ensureProject failing: owes no, stops nothing', async () => {
    const r = await rig();
    r.body.projectAnswer = { ok: false, detail: 'the listing failed' };
    const { detail, row } = await failed(r);
    expect(detail).toBe('the listing failed');
    expect(r.events).toEqual(['poolAnswer', 'designatePending', 'ensureProject', 'failPending']);
    expect(r.failOwes).toEqual([false]);
    expect(row.stopsOwed).toEqual([]);
  });

  it('create failing with created no: owes no, stops nothing', async () => {
    const r = await rig();
    r.body.createAnswer = () => ({ ok: false, detail: 'ccd refused', created: 'no' });
    const { detail, row } = await failed(r);
    expect(detail).toBe('ccd refused');
    expect(r.events).toEqual(['poolAnswer', 'designatePending', 'ensureProject', 'create', 'failPending']);
    expect(r.failOwes).toEqual([false]);
    expect(row.stopsOwed).toEqual([]);
  });

  it('create failing with created yes: owes the stop and drains it (markers off, set cleared, profile cleared, stop)', async () => {
    const r = await rig();
    r.body.createAnswer = () => ({ ok: false, detail: 'lost: yes', created: 'yes' });
    const { id, detail, row } = await failed(r);
    expect(detail).toBe('lost: yes');
    expect(r.events).toEqual([
      'poolAnswer', 'designatePending', 'ensureProject', 'create', 'failPending', 'keepAwake-off', 'writeSet', 'clearProfile', 'stop',
    ]);
    expect(r.failOwes).toEqual([true]);
    expect(r.body.idsOf('stop')).toEqual([id]);
    expect(r.body.calls.filter((c) => c.op === 'writeSet').at(-1)).toMatchObject({ id, extra: { poolset: '', acctorder: '' } });
    expect(row.stopsOwed).toEqual([]);
  });

  it('create failing with created unknown: recorded owed, NOT drained in the same call', async () => {
    const r = await rig();
    r.body.createAnswer = () => ({ ok: false, detail: 'lost: unknown', created: 'unknown' });
    r.body.stopAnswer = () => ({ ok: true, absent: true });
    const { id, detail, row } = await failed(r);
    expect(detail).toBe('lost: unknown');
    expect(r.events).toEqual(['poolAnswer', 'designatePending', 'ensureProject', 'create', 'failPending']);
    expect(r.failOwes).toEqual([true]);
    expect(row.stopsOwed).toEqual([id]);
  });

  it('the bind failing (the attempt is gone): detail names it, and the created body is stopped', async () => {
    const r = await rig();
    r.body.createAnswer = () => { r.coord.retire(journal, { actor: OPERATOR, at: 1, opKey: 'r' }); return { ok: true, generation: GEN }; };
    const res = await post(r);
    expect(res.statusCode).toBe(502);
    const j = res.json();
    expect(j).toMatchObject({ ok: false, error: 'fleetFailed' });
    expect(j.detail).toContain('the attempt is no longer pending (');
    expect(r.body.idsOf('stop')).toEqual([j.sessionId]);
    expect(r.events.slice(0, 5)).toEqual(['poolAnswer', 'designatePending', 'ensureProject', 'create', 'bindPendingGeneration']);
    // The set write after the bind never runs; the only one is the drain's clearing write. No keep-awake on, no prompt.
    expect(r.events.slice(5)).toEqual(['failPending', 'keepAwake-off', 'writeSet', 'clearProfile', 'stop']);
    expect(r.body.calls.filter((c) => c.op === 'writeSet').map((c) => c.extra)).toEqual([{ poolset: '', acctorder: '' }]);
    expect(r.host.delivered).toEqual([]);
  });

  it('writeSet failing: owes yes, drains (off, clearing set, profile, stop), no prompt', async () => {
    const r = await rig();
    r.body.setAnswer = { ok: false, detail: 'route write refused' };
    const { id, detail, row } = await failed(r);
    expect(detail).toBe('route write refused');
    expect(r.events).toEqual([
      'poolAnswer', 'designatePending', 'ensureProject', 'create', 'bindPendingGeneration', 'writeSet', 'failPending',
      'keepAwake-off', 'writeSet', 'clearProfile', 'stop',
    ]);
    expect(r.failOwes).toEqual([true]);
    expect(r.body.idsOf('stop')).toEqual([id]);
    expect(row.stopsOwed).toEqual([]);
  });

  it('keepAwake failing: owes yes, drains, no prompt, no item', async () => {
    const r = await rig();
    r.body.keepAwakeAnswer = (s) => (s === 'on' ? { ok: false, detail: 'unreadable marker' } : { ok: true, foreign: [] });
    const { id, detail, row } = await failed(r);
    expect(detail).toBe('unreadable marker');
    expect(r.events).toEqual([
      'poolAnswer', 'designatePending', 'ensureProject', 'create', 'bindPendingGeneration', 'writeSet', 'keepAwake-on', 'failPending',
      'keepAwake-off', 'writeSet', 'clearProfile', 'stop',
    ]);
    expect(r.failOwes).toEqual([true]);
    expect(r.body.idsOf('stop')).toEqual([id]);
    expect(row.stopsOwed).toEqual([]);
    expect(items(r)).toEqual([]);
  });
});

describe('designate: a foreign marker and a first prompt that is not delivered', () => {
  it('a foreign keep-awake marker still succeeds and raises one item naming the body and the marker', async () => {
    const r = await rig();
    r.body.keepAwakeAnswer = (s) => (s === 'on' ? { ok: true, foreign: ['no-hibernate'] } : { ok: true, foreign: [] });
    const res = await post(r);
    expect(res.statusCode).toBe(200);
    const id = res.json().sessionId as string;
    expect(res.json()).toMatchObject({ state: 'pending', awake: true, prompted: true });
    const list = items(r);
    expect(list).toHaveLength(1);
    expect(list[0]!.title).toBe(`The new Overlord body ${id} carries a keep-awake marker Overlord did not write`);
    expect(list[0]!.why).toContain('(no-hibernate)');
    expect(r.events.slice(-2)).toEqual(['keepAwake-on', `deliver:${PROMPT}`]);
    expect(r.body.idsOf('stop')).toEqual([]);
  });

  it('a first prompt that does not answer sent says prompted: false and keeps the attempt pending', async () => {
    for (const answer of [{ kind: 'refused', reason: 'draft-present' }, { kind: 'unreachable', detail: 'gone' }] as DeliverResult[]) {
      const r = await rig();
      r.host.answer = answer;
      const res = await post(r);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ state: 'pending', prompted: false, awake: true });
      expect(view(r)!.pending).not.toBeNull();
      expect(r.body.idsOf('stop')).toEqual([]);
    }
  });
});

// ── rebind ────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('rebind: the forced stop comes before the pending row, then the same create steps', () => {
  it('a forced rebind stops the old body, writes the pending row, then runs the create steps; the answer shape', async () => {
    const r = await rig({ bound: true });
    const at = r.time.ports.clock.wall();
    const res = await rebind(r, { force: true });
    expect(res.statusCode).toBe(200);
    expect(r.events).toEqual([
      'poolAnswer', 'stop', 'rebindPending', 'ensureProject', 'create', 'bindPendingGeneration', 'writeSet', 'keepAwake-on', `deliver:${PROMPT}`,
    ]);
    const j = res.json();
    const id = j.sessionId as string;
    expect(Object.keys(j).sort()).toEqual(['awake', 'deadlineAt', 'forced', 'kind', 'ok', 'previous', 'prompted', 'sessionId', 'state']);
    expect(j).toMatchObject({ ok: true, state: 'pending', kind: 'rebind', previous: r.oldId, forced: true, awake: true, prompted: true });
    expect(j.deadlineAt - at).toBe(PENDING_MS);
    expect(r.body.calls.find((c) => c.op === 'stop')!.id).toBe(r.oldId);
    expect(r.body.idsOf('create')).toEqual([id]);
    expect(Object.keys((r.body.calls.find((c) => c.op === 'create')!.extra as { route: object }).route).sort()).toEqual(['class', 'profile', 'profiledigest']);
  });

  it('a rebind whose create fails answers the same 502 and drains the new body only', async () => {
    const r = await rig({ bound: true });
    r.body.createAnswer = () => ({ ok: false, detail: 'lost: yes', created: 'yes' });
    const res = await rebind(r, { force: true });
    expect(res.statusCode).toBe(502);
    const j = res.json();
    expect(Object.keys(j).sort()).toEqual(['detail', 'error', 'ok', 'sessionId']);
    expect(j).toMatchObject({ ok: false, error: 'fleetFailed', detail: 'lost: yes' });
    expect(r.body.idsOf('stop')).toEqual([r.oldId, j.sessionId]);
  });
});
