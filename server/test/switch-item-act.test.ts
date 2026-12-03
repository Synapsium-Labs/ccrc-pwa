// Overlord wave 311 (switch items, run 4796; plan `docs/superpowers/plans/2026-12-03-switch-item-act.md`): the raise of a
// switch item and the operator's tap on it, over `buildServer`, a fixture HOME, a real store and a real sign-in. Neutral names
// (prog-a, lane-a, worker-a). Every refusal of the tap is pinned against the Shadow lanes door's own answer in the same rig.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { hashLine, type ScryptParams } from '../src/auth/secret.js';
import { NotifyLog } from '../src/notifylog.js';
import { LANE_ARM_FEED_TITLE, type LaneArmChoice, type LaneArmLane } from '../../shared/lane-arm.js';
import { laneArmItemAction } from '../../shared/ledgers.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const PASS = 'correct horse battery staple';
const FAST: ScryptParams = { n: 1024, r: 8, p: 1, keylen: 32 };
const TOKEN = { 'x-ccrc-mail-token': ID_GATE_TOKEN };
const as = (who: string): { byId: string; byUuid: string } => ({ byId: who, byUuid: `u-${who}` });

let app: FastifyInstance | null = null;
afterEach(async () => {
  await app?.close();
  app = null;
  removeTmpFixtures();
});

interface Rig { app: FastifyInstance; coord: CoordStore; cookie: string | null }

/** prog-a is claimed by lane-a, with one working run; worker-a is its worker. `armed` writes a passphrase and signs in. */
async function rig(o: { armed?: boolean } = {}): Promise<Rig> {
  const armed = o.armed ?? true;
  const home = mkTmp('ccrc-switch-item-act-');
  for (const id of ['lane-a', 'worker-a']) seedRow(home, id, { project: 'project-a' });
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  if (armed) writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine(PASS, FAST, 1)}\n`, { mode: 0o600 });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const rec = recorder();
  const base = testDeps(home, rec.run);
  // The feed log, as the Shadow lanes door's own suite gives it: without one the notice sink records no feed row.
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  await notifyLog.load();
  app = await buildServer({ ...base, notifyLog, cfg: { ...base.cfg, authEnabled: armed }, mailToken: ID_GATE_TOKEN, coord }, new Bus());
  const run = (coord.openRun({ program: 'prog-a', title: 'Prog A', project: 'project-a', wave: 1, waveOf: 3, claimedBy: 'lane-a' }) as { id: number }).id;
  coord.markDispatched(run, 'worker-a', 'worker-a', 'ws/worker-a', false);
  coord.advance(run, 'dispatched', 'coordinator');
  coord.advance(run, 'working', 'coordinator');
  let cookie: string | null = null;
  if (armed) {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASS } });
    expect(login.statusCode, login.body).toBe(204);
    const set = login.headers['set-cookie'];
    const line = Array.isArray(set) ? set[0]! : String(set);
    cookie = line.slice(0, line.indexOf(';'));
  }
  return { app, coord, cookie };
}
const signedIn = (r: Rig): Record<string, string> => (r.cookie === null ? {} : { cookie: r.cookie });

const raiseBody = (o: { who?: string; kind?: string; laneArm?: unknown }) => ({
  ...as(o.who ?? 'lane-a'), kind: o.kind ?? 'do', neededBy: 'soon', title: 'Set the row', why: 'The lane is ready.', how: [],
  ...(o.kind === 'decide' ? { options: ['a', 'b'], recommended: 0, recommendedWhy: 'a is better' } : {}),
  ...(o.laneArm === undefined ? {} : { laneArm: o.laneArm }),
});
const raise = (r: Rig, o: Parameters<typeof raiseBody>[0]) =>
  r.app.inject({ method: 'POST', url: '/api/programmes/prog-a/items', headers: TOKEN, payload: raiseBody(o) });
const raised = async (r: Rig, lane: LaneArmLane, target: LaneArmChoice): Promise<number> => {
  const res = await raise(r, { laneArm: { lane, target } });
  expect(res.statusCode, res.body).toBe(200);
  return (res.json() as { id: number }).id;
};
const tap = (r: Rig, id: number, body?: unknown, headers: Record<string, string> = signedIn(r)) =>
  r.app.inject({ method: 'POST', url: `/api/items/${id}/act`, headers, ...(body === undefined ? {} : { payload: body as never }) });
const door = (r: Rig, payload: Record<string, unknown>) =>
  r.app.inject({ method: 'POST', url: '/api/coord/lane-arm', headers: signedIn(r), payload });
const stored = (r: Rig, lane: LaneArmLane) => r.coord.laneArmSetting(lane);
const feed = (r: Rig) => r.coord.feedEvents(50).filter((e) => e.title === LANE_ARM_FEED_TITLE.changed).map((e) => e.body);
const mailsTo = (r: Rig, to: string) =>
  r.coord.db.prepare('SELECT fromId, subject, body FROM mail WHERE toId = ? ORDER BY id').all(to) as { fromId: string; subject: string; body: string }[];

describe('the raise of a switch item', () => {
  it('stores the action and answers it; a plain item answers action null', async () => {
    const r = await rig();
    const res = await raise(r, { laneArm: { lane: 'kit-launch', target: 'live' } });
    expect(res.statusCode, res.body).toBe(200);
    const { id, action } = res.json() as { id: number; action: unknown };
    expect(action).toEqual({ verb: 'lane-arm', lane: 'kit-launch', target: 'live' });
    expect(r.coord.itemById(id)!.action).toEqual(action);
    expect((await raise(r, {})).json()).toMatchObject({ ok: true, action: null });
  });

  it('refuses a bad field with bad-request: a decide item, an unknown row, a bad target, an extra key', async () => {
    const r = await rig();
    for (const o of [
      { kind: 'decide', laneArm: { lane: 'kit-launch', target: 'live' } },
      { laneArm: { lane: 'no-such-lane', target: 'live' } },
      { laneArm: { lane: 'kit-launch', target: 'LIVE' } },
      { laneArm: { lane: 'kit-launch', target: 'live', extra: 1 } },
      { laneArm: 'kit-launch' },
    ]) {
      const res = await raise(r, o);
      expect(res.statusCode, JSON.stringify(o)).toBe(400);
      expect(res.json().error).toBe('bad-request');
    }
  });

  it('refuses a row that already reads the target, Live on a gated row, and an unreadable row', async () => {
    const r = await rig();
    const already = await raise(r, { laneArm: { lane: 'kit-launch', target: 'shadow' } });
    expect([already.statusCode, already.json()]).toEqual([409, { ok: false, error: 'lane-already', detail: 'Kit for reviewers already reads shadow' }]);
    const gated = await raise(r, { laneArm: { lane: 'approval-park', target: 'live' } });
    expect([gated.statusCode, gated.json().error]).toEqual([409, 'lane-gated']);
    r.coord.db.exec('DROP TABLE lane_arm_settings');
    const unreadable = await raise(r, { laneArm: { lane: 'kit-launch', target: 'live' } });
    expect([unreadable.statusCode, unreadable.json().error]).toEqual([503, 'state-unreadable']);
  });

  it('refuses a second open switch item for the same row, naming the first; another row is fine', async () => {
    const r = await rig();
    const first = await raised(r, 'kit-launch', 'live');
    const second = await raise(r, { laneArm: { lane: 'kit-launch', target: 'live' } });
    expect([second.statusCode, second.json()]).toEqual([409, { ok: false, error: 'switch-item-open', id: first, detail: `item ${first} already asks to switch kit-launch` }]);
    expect((await raise(r, { laneArm: { lane: 'kit-gateway', target: 'live' } })).statusCode).toBe(200);
  });

  it('refuses anyone but the programme\'s coordinator, as every raise does', async () => {
    const r = await rig();
    const res = await raise(r, { who: 'worker-a', laneArm: { lane: 'kit-launch', target: 'live' } });
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toBe('not-your-programme');
  });
});

describe('the operator\'s tap on a switch item', () => {
  it('Live: the first tap answers the door\'s confirm; the confirmed tap writes the row, records the feed, closes the item and mails the raiser', async () => {
    const r = await rig();
    const id = await raised(r, 'kit-launch', 'live');
    const ask = await tap(r, id);
    const doorAsk = await door(r, { lane: 'kit-launch', choice: 'live' });
    expect([ask.statusCode, ask.json()]).toEqual([doorAsk.statusCode, doorAsk.json()]);
    expect(ask.statusCode).toBe(409);
    expect(r.coord.itemById(id)!.state).toBe('open');
    const res = await tap(r, id, { confirm: (ask.json() as { confirmKey: string }).confirmKey });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, switched: true, item: { id, state: 'done' } });
    expect(stored(r, 'kit-launch')).toMatchObject({ choice: 'live' });
    expect(r.coord.itemHistory(id).at(-1)).toMatchObject({ act: 'act', actor: 'operator', note: 'Kit for reviewers set live' });
    expect(feed(r)).toEqual([expect.stringMatching(new RegExp(`^kit-launch: shadow -> live; by .+ via item ${id}$`))]);
    expect(mailsTo(r, 'lane-a').at(-1)).toMatchObject({ fromId: 'operator', subject: `switch item ${id} done: Kit for reviewers set live` });
  });

  it('Shadow is one tap', async () => {
    const r = await rig();
    r.coord.setLaneArm('kit-gateway', 'live', 5);
    const id = await raised(r, 'kit-gateway', 'shadow');
    const res = await tap(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, switched: true });
    expect(stored(r, 'kit-gateway')).toMatchObject({ choice: 'shadow' });
    expect(r.coord.itemById(id)!.state).toBe('done');
  });

  it('a row that already reads the target closes the item with its note, and writes nothing', async () => {
    const r = await rig();
    const id = await raised(r, 'kit-launch', 'live');
    r.coord.setLaneArm('kit-launch', 'live', 7);
    const res = await tap(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, switched: false, item: { state: 'done' } });
    expect(stored(r, 'kit-launch')).toMatchObject({ choice: 'live', updatedAt: 7 });
    expect(r.coord.itemHistory(id).at(-1)!.note).toBe('Kit for reviewers already read live; nothing was changed');
    expect(feed(r)).toEqual([]);
  });

  it('each refusal of the Shadow lanes decision answers exactly as that door does, and the item stays raised', async () => {
    const r = await rig();
    // lane-gated: a gate that stands after the raise (the raise refuses it, so the server's own writer raises this one).
    const gated = r.coord.raiseItem({ program: 'prog-a', runId: null, raisedBy: 'lane-a', kind: 'do', title: 'Park', why: 'w', how: [],
      options: null, neededBy: 'soon', soonLabel: null, secretSlot: null, action: laneArmItemAction('approval-park', 'live') }, 1);
    // baseline-missing: a W1a row before the replay quiz's baseline, with the right key.
    const anchor = await raised(r, 'anchor-slot', 'live');
    // confirm-required: no key.
    const kit = await raised(r, 'kit-launch', 'live');
    const pairs: [number, unknown, Record<string, unknown>][] = [
      [gated, undefined, { lane: 'approval-park', choice: 'live' }],
      [anchor, { confirm: 'anchor-slot:shadow:0' }, { lane: 'anchor-slot', choice: 'live', confirm: 'anchor-slot:shadow:0' }],
      [kit, undefined, { lane: 'kit-launch', choice: 'live' }],
    ];
    const errors: string[] = [];
    for (const [id, body, lane] of pairs) {
      const a = await tap(r, id, body);
      const d = await door(r, lane);
      expect([a.statusCode, a.json()], JSON.stringify(lane)).toEqual([d.statusCode, d.json()]);
      errors.push((a.json() as { error: string }).error);
      expect(r.coord.itemById(id)!.state).toBe('open');
    }
    // state-unreadable: the table lost after the raise.
    r.coord.db.exec('DROP TABLE lane_arm_settings');
    const a = await tap(r, kit, { confirm: 'kit-launch:shadow:0' });
    const d = await door(r, { lane: 'kit-launch', choice: 'live', confirm: 'kit-launch:shadow:0' });
    expect([a.statusCode, a.json()]).toEqual([d.statusCode, d.json()]);
    errors.push((a.json() as { error: string }).error);
    expect(errors).toEqual(['lane-gated', 'baseline-missing', 'confirm-required', 'state-unreadable']);
    expect(r.coord.itemById(kit)!.state).toBe('open');
  });

  it('is refused while sign-in is dark (auth-off), and nothing moves', async () => {
    const r = await rig({ armed: false });
    const id = await raised(r, 'kit-launch', 'live');
    const res = await tap(r, id, { confirm: 'kit-launch:shadow:0' });
    expect(res.json().error).toBe('auth-off');
    expect(r.coord.itemById(id)!.state).toBe('open');
    expect(stored(r, 'kit-launch')).toMatchObject({ choice: 'shadow', updatedAt: 0 });
  });

  it('is refused to a caller with the box token and no console session, and nothing moves', async () => {
    const r = await rig();
    const id = await raised(r, 'kit-gateway', 'live');
    const res = await tap(r, id, { confirm: 'kit-gateway:shadow:0' }, TOKEN);
    expect(res.statusCode).toBe(401);
    expect(r.coord.itemById(id)!.state).toBe('open');
    expect(stored(r, 'kit-gateway')).toMatchObject({ choice: 'shadow', updatedAt: 0 });
  });

  it('a confirm key on any other item is refused', async () => {
    const r = await rig();
    const plain = (await raise(r, {})).json() as { id: number };
    const res = await tap(r, plain.id, { confirm: 'x' });
    expect(res.statusCode).not.toBe(200);
    expect(r.coord.itemById(plain.id)!.state).toBe('open');
  });
});

describe('a tick on a switch item (call 3091)', () => {
  it('is refused, naming the tap; the item stays open and the row is untouched', async () => {
    const r = await rig();
    for (const [lane, target, words] of [['kit-launch', 'live', 'use Set live'], ['kit-gateway', 'shadow', 'use Set to shadow']] as const) {
      if (target === 'shadow') r.coord.setLaneArm(lane, 'live', 3);
      const id = await raised(r, lane, target);
      const res = await r.app.inject({ method: 'POST', url: `/api/items/${id}/tick`, headers: signedIn(r), payload: {} });
      expect(res.statusCode, res.body).toBe(409);
      expect(res.json()).toMatchObject({ ok: false, error: 'not-open', detail: expect.stringContaining(words) });
      expect(r.coord.itemById(id)!.state).toBe('open');
    }
    expect(stored(r, 'kit-launch')).toMatchObject({ choice: 'shadow', updatedAt: 0 });
    expect(stored(r, 'kit-gateway')).toMatchObject({ choice: 'live', updatedAt: 3 });
  });
});

describe('the operator\'s "Not now" on a switch item (review 4828 A)', () => {
  const decline = (r: Rig, id: number, headers: Record<string, string> = signedIn(r)) =>
    r.app.inject({ method: 'POST', url: `/api/items/${id}/decline`, headers });

  it('closes the item with its note, mails the raiser in the move, and frees the row for another switch item', async () => {
    const r = await rig();
    const id = await raised(r, 'kit-launch', 'live');
    const res = await decline(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, item: { id, state: 'dismissed' } });
    expect(r.coord.itemById(id)!.state).toBe('dismissed');
    const note = 'not now: Kit for reviewers was not set live; nothing was changed';
    expect(r.coord.itemHistory(id).at(-1)).toMatchObject({ act: 'decline', note });
    expect(mailsTo(r, 'lane-a').filter((m) => m.subject.startsWith(`switch item ${id} declined`))).toEqual([
      { fromId: 'operator', subject: `switch item ${id} declined: ${note}`, body: expect.stringContaining('"Not now"') },
    ]);
    expect((await raise(r, { laneArm: { lane: 'kit-launch', target: 'live' } })).statusCode).toBe(200);
  });

  it('never writes the row: neither Live nor Shadow, and no feed row', async () => {
    const r = await rig();
    r.coord.setLaneArm('kit-gateway', 'live', 4);
    const live = await raised(r, 'kit-launch', 'live');
    const shadow = await raised(r, 'kit-gateway', 'shadow');
    for (const id of [live, shadow]) expect((await decline(r, id)).statusCode).toBe(200);
    expect(stored(r, 'kit-launch')).toMatchObject({ choice: 'shadow', updatedAt: 0 });
    expect(stored(r, 'kit-gateway')).toMatchObject({ choice: 'live', updatedAt: 4 });
    expect(feed(r)).toEqual([]);
  });

  it('works while sign-in is dark, as the Keep does, and still writes nothing', async () => {
    const r = await rig({ armed: false });
    const id = await raised(r, 'kit-launch', 'live');
    expect((await decline(r, id)).statusCode).toBe(200);
    expect(r.coord.itemById(id)!.state).toBe('dismissed');
    expect(stored(r, 'kit-launch')).toMatchObject({ choice: 'shadow', updatedAt: 0 });
  });

  it('a declined item takes no tap and no second decline', async () => {
    const r = await rig();
    const id = await raised(r, 'kit-launch', 'live');
    expect((await decline(r, id)).statusCode).toBe(200);
    expect((await decline(r, id)).json().error).toBe('not-open');
    expect((await tap(r, id, { confirm: 'kit-launch:shadow:0' })).json().error).toBe('not-open');
    expect(stored(r, 'kit-launch')).toMatchObject({ choice: 'shadow', updatedAt: 0 });
  });

  it('a plain item still takes no decline', async () => {
    const r = await rig();
    const plain = (await raise(r, {})).json() as { id: number };
    const res = await decline(r, plain.id);
    expect([res.statusCode, res.json().error]).toEqual([409, 'not-open']);
    expect(r.coord.itemById(plain.id)!.state).toBe('open');
  });
});
