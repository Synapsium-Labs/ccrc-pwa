// Overlord auto-start PR 3, Task 2: a characterization of the Restart door's steps, written BEFORE they move out of
// `coord/overlordRoutes.ts` into `overlordStartSteps.ts` (CLAUDE.md: "Characterization tests first when moving code"). It drives
// the REAL routes (`registerOverlordRoutes`) over a real `CoordStore`, with ONE ordered event log shared by a recording fake body,
// a fake host and a wrapper over `failPending`, so it pins today's inputs and outputs for every arm of the door: nothing bound,
// an attempt pending, the anchor slot unarmed, a body that is alive, an overdue attempt ended, an owed stop that fails, ensure
// failing, keep-awake failing, a foreign marker, and the first prompt. It also pins the non-forced Rebind's steps after its pending
// write, which the start lane runs too. It must stay green across the move unchanged; the move commit changes nothing here.
// Review 4992 A1 added, after the move, the three arms no case had pinned: ending the overdue attempt throws, ending it is refused,
// and the designation unreadable on the steps' own re-read.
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
import { DESIGNATE_LANES, type OverlordBodyState } from '../src/coord/overlordDesignation.js';
import type { AuthorityAppender } from '../src/coord/overlordDesignationStore.js';
import type { AuthorityAppend } from '../src/coord/overlordAuthorityJournal.js';
import type { AccountGate } from '../src/accounts/gate.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import type { DeliverResult } from '../src/continuity/sessionHost.js';
import { ANCHOR_SLOT_LANE } from '../../shared/lane-arm.js';
import { DESIGNATE_CCD_WORDS } from '../../shared/overlord-designation.js';
import { fakeTime } from './fakeTime.js';
import { ROSTER, limit } from './sim/designationSets.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

let template = '';
const opened: DatabaseSync[] = [];
const apps: FastifyInstance[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-overlord-restart-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close();
  for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } }
});
afterAll(() => removeTmpFixtures());

const PAYLOAD = { model: 'opus', accountPools: { pools: ['pool-a', 'pool-b'], untagged: false } };
const GEN = '11111111-2222-3333-4444-555555555555';
const PROMPT = 'overlord-first-prompt';
const HEALTHY = Object.fromEntries(
  ['lane-a', 'lane-b', 'lane-c', 'lane-d', 'lane-pay'].map((id) => [id, limit()]).concat([['lane-off', limit({ disabled: true })]]));
const ANSWER = {
  kind: 'answer', answer: { side: 'set:pool-a', verdict: 'serve', poolSide: 'account', poolState: 'untagged', crossing: 'none', account: 'lane-a' },
} as const;

class FakeBody implements OverlordBody {
  readonly events: string[] = [];
  readonly calls: { op: string; id?: string; extra?: unknown }[] = [];
  createAnswer: (id: string) => CreateAnswer = () => ({ ok: true, generation: GEN });
  ensureAnswer: BodyAnswer = { ok: true };
  keepAwakeAnswer: (state: 'on' | 'off') => KeepAwakeAnswer = () => ({ ok: true, foreign: [] });
  stopAnswer: (id: string) => StopAnswer = () => ({ ok: true, absent: false });
  private note(op: string, id?: string, extra?: unknown): void { this.events.push(op); this.calls.push({ op, id, extra }); }
  async ensureProject() { this.note('ensureProject'); return { ok: true } as const; }
  async create(slug: string, id: string, wrapper: string, route: Record<string, string | undefined>) {
    this.note('create', id, { slug, wrapper, route });
    return this.createAnswer(id);
  }
  async writeSet(id: string, set: { poolset: string; acctorder: string }) { this.note('writeSet', id, set); return { ok: true } as const; }
  async clearProfile(id: string) { this.note('clearProfile', id); return { ok: true } as const; }
  async writeClass(id: string, cls: string) { this.note('writeClass', id, cls); return { ok: true } as const; }
  async poolAnswer(id: string) { this.note('poolAnswer', id); return ANSWER; }
  async keepAwake(id: string, state: 'on' | 'off') { this.note(`keepAwake-${state}`, id); return this.keepAwakeAnswer(state); }
  async ensure(id: string) { this.note('ensure', id); return this.ensureAnswer; }
  async stop(id: string) { this.note('stop', id); return this.stopAnswer(id); }
  idsOf(op: string): (string | undefined)[] { return this.calls.filter((c) => c.op === op).map((c) => c.id); }
}

const journal: AuthorityAppender = {
  appendInTx: (): AuthorityAppend => ({ ok: true, kind: 'appended', record: {} } as unknown as AuthorityAppend),
};

interface Rig {
  app: FastifyInstance; db: DatabaseSync; coord: CoordStore; body: FakeBody; events: string[];
  host: { answer: DeliverResult; readonly delivered: string[] }; time: ReturnType<typeof fakeTime>;
  /** The Restart door's reading of the bound body, read per request. */
  state: { value: OverlordBodyState };
  /** Each `failPending` call: its id, its outcome and its `owes`. */
  fails: { id: string; outcome: string; owes: boolean }[];
  oldId: string;
}

async function rig(opts: { bound?: boolean; withBody?: boolean } = {}): Promise<Rig> {
  const dir = path.join(mkTmp('ccrc-overlord-restart-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  const coord = new CoordStore(db);
  for (const lane of DESIGNATE_LANES) coord.setLaneArm(lane, 'live', 1);
  const body = new FakeBody();
  const events = body.events;
  const time = fakeTime();
  const fails: Rig['fails'] = [];
  const realRebind = coord.rebindPending.bind(coord);
  coord.rebindPending = (...a) => { events.push('rebindPending'); return realRebind(...a); };
  const realBind = coord.bindPendingGeneration.bind(coord);
  coord.bindPendingGeneration = (...a) => { events.push('bindPendingGeneration'); return realBind(...a); };
  const realFail = coord.failPending.bind(coord);
  coord.failPending = (...a) => { fails.push({ id: a[0] as string, outcome: a[1] as string, owes: a[3] as boolean }); events.push('failPending'); return realFail(...a); };
  const realStopDone = coord.stopDone.bind(coord);
  coord.stopDone = (...a) => { events.push('stopDone'); return realStopDone(...a); };
  const host = {
    answer: { kind: 'sent' } as DeliverResult, delivered: [] as string[],
    async deliver(id: string, prompt: string): Promise<DeliverResult> { events.push(`deliver:${prompt}`); host.delivered.push(`${id}:${prompt}`); return host.answer; },
  };
  const state: Rig['state'] = { value: { kind: 'asleep' } };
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
      ...(opts.withBody === false ? {} : { body: () => state.value }),
    },
  });
  await app.ready();
  apps.push(app);
  const r: Rig = { app, db, coord, body, events, host, time, state, fails, oldId: '' };
  if (opts.bound !== false) {
    const made = await r.app.inject({ method: 'POST', url: '/api/overlord/designate', payload: PAYLOAD });
    expect(made.statusCode).toBe(200);
    r.oldId = made.json().sessionId as string;
    expect(coord.goLive(journal, r.oldId, GEN, time.ports.clock.wall())).toMatchObject({ ok: true, changed: true });
    events.length = 0; body.calls.length = 0; host.delivered.length = 0; fails.length = 0;
  }
  return r;
}

const restart = (r: Rig) => r.app.inject({ method: 'POST', url: '/api/overlord/restart', payload: {} });
const view = (r: Rig) => { const x = r.coord.designationRead(); return x.kind === 'unmeasured' ? null : x.row; };
const items = (r: Rig): { title: string; why: string }[] => r.db.prepare('SELECT title, why FROM operator_items').all() as { title: string; why: string }[];
/** A pending rebind beside the live binding, written through the store's own writer (the actor is the operator's). */
const pendBeside = (r: Rig, deadlineAt: number): string => {
  const id = 'overlord-pend0001';
  const actor = attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) })
    .operator(gateActorOf('device-a', 'abcdef0123456789'));
  expect(r.coord.rebindPending({ sessionId: id, deadlineAt, actor, at: r.time.ports.clock.wall() })).toMatchObject({ ok: true });
  r.events.length = 0;
  return id;
};

describe('Restart: the refusals before any act', () => {
  it('nothing bound answers 404 not-found and calls nothing', async () => {
    const r = await rig({ bound: false });
    const res = await restart(r);
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ ok: false, error: 'not-found', detail: 'no Overlord is bound, so there is nothing to restart' });
    expect(r.events).toEqual([]);
  });

  it('an attempt pending inside its deadline answers overlord-attempt-pending and calls nothing', async () => {
    const r = await rig();
    pendBeside(r, r.time.ports.clock.wall() + 60_000);
    const res = await restart(r);
    expect(res.json()).toMatchObject({ ok: false, error: 'overlord-attempt-pending', detail: 'an attempt is pending on the designation' });
    expect(r.events).toEqual([]);
  });

  it('a body that is up, down or unmeasured answers overlord-body-alive with the decider\'s detail', async () => {
    for (const [value, detail] of [[{ kind: 'up' }, 'alive'], [{ kind: 'down', since: null }, 'restarting'], [{ kind: 'unmeasured', why: 'x' }, 'unmeasured']] as const) {
      const r = await rig();
      r.state.value = value;
      const res = await restart(r);
      expect(res.json()).toMatchObject({ ok: false, error: 'overlord-body-alive', detail });
      expect(r.events).toEqual([]);
    }
  });

  it('no body reading wired reads unmeasured, and answers overlord-body-alive', async () => {
    const r = await rig({ withBody: false });
    expect((await restart(r)).json()).toMatchObject({ ok: false, error: 'overlord-body-alive', detail: 'unmeasured' });
  });

  it('the anchor slot not live answers overlord-lanes-unarmed naming it', async () => {
    const r = await rig();
    r.coord.setLaneArm(ANCHOR_SLOT_LANE, 'shadow', 2);
    const res = await restart(r);
    expect(res.json()).toMatchObject({ ok: false, error: 'overlord-lanes-unarmed', lanes: [{ lane: ANCHOR_SLOT_LANE, reads: 'shadow' }] });
    expect(r.events).toEqual([]);
  });
});

describe('Restart: the acts, in today\'s order', () => {
  it('a dead body: ensure, keep-awake on, the first prompt; the answer shape', async () => {
    for (const value of [{ kind: 'asleep' }, { kind: 'gone', cause: 'absent' }] as const) {
      const r = await rig();
      r.state.value = value;
      const res = await restart(r);
      expect(res.statusCode).toBe(200);
      expect(r.events).toEqual(['ensure', 'keepAwake-on', `deliver:${PROMPT}`]);
      expect(r.body.idsOf('ensure')).toEqual([r.oldId]);
      expect(r.body.idsOf('keepAwake-on')).toEqual([r.oldId]);
      expect(r.host.delivered).toEqual([`${r.oldId}:${PROMPT}`]);
      const j = res.json();
      expect(Object.keys(j).sort()).toEqual(['awake', 'ok', 'prompted', 'sessionId']);
      expect(j).toEqual({ ok: true, sessionId: r.oldId, awake: true, prompted: true });
    }
  });

  it('an attempt past its deadline is failed deadline-passed (owed) and drained before the ensure', async () => {
    const r = await rig();
    const pend = pendBeside(r, r.time.ports.clock.wall() - 1);
    const res = await restart(r);
    expect(res.statusCode).toBe(200);
    expect(r.fails).toEqual([{ id: pend, outcome: 'deadline-passed', owes: true }]);
    expect(r.events).toEqual([
      'failPending', 'keepAwake-off', 'writeSet', 'clearProfile', 'stop', 'stopDone', 'ensure', 'keepAwake-on', `deliver:${PROMPT}`,
    ]);
    expect(r.body.idsOf('stop')).toEqual([pend]);
    expect(view(r)).toMatchObject({ pending: null, stopsOwed: [], lastAttempt: { sessionId: pend, outcome: 'deadline-passed' } });
  });

  // Review 4992 A1: the three refusal arms of the moved steps no case pinned, each text-identical across the move.
  it('ending the overdue attempt throws: answers unavailable naming it, and ensures nothing', async () => {
    const r = await rig();
    const pend = pendBeside(r, r.time.ports.clock.wall() - 1);
    r.coord.failPending = () => { r.events.push('failPending'); throw new Error('database is locked'); };
    const res = await restart(r);
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ ok: false, error: 'unavailable', detail: `the overdue attempt of ${pend} could not be ended: database is locked` });
    expect(r.events).toEqual(['failPending']);
  });

  it('ending the overdue attempt is refused: answers unavailable naming it, and ensures nothing', async () => {
    const r = await rig();
    const pend = pendBeside(r, r.time.ports.clock.wall() - 1);
    r.coord.failPending = () => { r.events.push('failPending'); return { ok: false, reason: 'bad-outcome' }; };
    const res = await restart(r);
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ ok: false, error: 'unavailable', detail: `the overdue attempt of ${pend} could not be ended` });
    expect(r.events).toEqual(['failPending']);
  });

  it('the designation unreadable on the steps\' own re-read answers unavailable, and ensures nothing', async () => {
    const r = await rig();
    pendBeside(r, r.time.ports.clock.wall() - 1);
    const realRead = r.coord.designationRead.bind(r.coord);
    // readable for the door's verdict; unreadable once the steps have ended the overdue attempt and read the row again
    r.coord.designationRead = () => (r.events.includes('failPending') ? { kind: 'unmeasured', why: 'the row could not be parsed' } : realRead());
    const res = await restart(r);
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ ok: false, error: 'unavailable', detail: 'the designation row could not be read' });
    expect(r.events).toEqual(['failPending']);
  });

  it('an owed stop that fails refuses overlord-body-alive, ensures nothing, and the id stays owed', async () => {
    const r = await rig();
    const pend = pendBeside(r, r.time.ports.clock.wall() - 1);
    r.body.stopAnswer = () => ({ ok: false, detail: 'refused' });
    const res = await restart(r);
    expect(res.json()).toMatchObject({ ok: false, error: 'overlord-body-alive', detail: `a stop the Overlord owes failed: ${pend}; nothing was started` });
    expect(r.events).toEqual(['failPending', 'keepAwake-off', 'writeSet', 'clearProfile', 'stop']);
    expect(view(r)!.stopsOwed).toEqual([pend]);
  });

  it('ensure failing answers 502 fleetFailed naming the bound id, with no keep-awake and no prompt', async () => {
    const r = await rig();
    r.body.ensureAnswer = { ok: false, detail: 'ensure refused' };
    const res = await restart(r);
    expect(res.statusCode).toBe(502);
    expect(res.json()).toMatchObject({ ok: false, error: 'fleetFailed', detail: 'ensure refused', sessionId: r.oldId });
    expect(r.events).toEqual(['ensure']);
  });

  it('keep-awake failing is said in the answer, never refused, and the prompt is still sent', async () => {
    const r = await rig();
    r.body.keepAwakeAnswer = () => ({ ok: false, detail: 'unreadable marker' });
    const res = await restart(r);
    expect(res.json()).toEqual({ ok: true, sessionId: r.oldId, awake: false, prompted: true });
    expect(r.events).toEqual(['ensure', 'keepAwake-on', `deliver:${PROMPT}`]);
    expect(items(r)).toEqual([]);
  });

  it('a foreign marker raises one item naming the body and the marker', async () => {
    const r = await rig();
    r.body.keepAwakeAnswer = () => ({ ok: true, foreign: ['no-roll'] });
    const res = await restart(r);
    expect(res.json()).toEqual({ ok: true, sessionId: r.oldId, awake: true, prompted: true });
    const list = items(r);
    expect(list).toHaveLength(1);
    expect(list[0]!.title).toBe(`The new Overlord body ${r.oldId} carries a keep-awake marker Overlord did not write`);
    expect(list[0]!.why).toContain('(no-roll)');
  });

  it('a first prompt that is not sent says prompted: false', async () => {
    for (const answer of [{ kind: 'refused', reason: 'draft-present' }, { kind: 'unreachable', detail: 'gone' }] as DeliverResult[]) {
      const r = await rig();
      r.host.answer = answer;
      expect((await restart(r)).json()).toEqual({ ok: true, sessionId: r.oldId, awake: true, prompted: false });
    }
  });
});

describe('Rebind, not forced: the steps after its pending write', () => {
  it('poolAnswer, rebindPending, then the create steps; nothing is stopped', async () => {
    const r = await rig();
    r.state.value = { kind: 'gone', cause: 'absent' };
    const res = await r.app.inject({ method: 'POST', url: '/api/overlord/rebind', payload: { force: false } });
    expect(res.statusCode).toBe(200);
    expect(r.events).toEqual([
      'poolAnswer', 'rebindPending', 'ensureProject', 'create', 'bindPendingGeneration', 'writeSet', 'keepAwake-on', `deliver:${PROMPT}`,
    ]);
    expect(r.body.idsOf('stop')).toEqual([]);
    expect(res.json()).toMatchObject({ ok: true, state: 'pending', kind: 'rebind', previous: r.oldId, forced: false, prompted: true });
  });
});
