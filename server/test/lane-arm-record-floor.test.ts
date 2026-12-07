// Kit wave 15 PR B, task B4 (plan `2026-12-03-kit-flows-engine-live.md`, Decision 4): the `flows-engine` row's measured gate.
// Live is refused 409 `shadow-record-short` while the shadow record holds fewer than `LANE_ARM_RECORD_MIN['flows-engine']`
// (3) distinct send verdicts, and as unreadable when the count could not be read. The count is a
// REQUIRED input of every decider over the shared rule (`laneArmRowRefusal`), so no door reaches Live without it.
//
// Three layers: the deciders (pure), the Shadow lanes card's door (`POST /api/coord/lane-arm`, a bare Fastify as
// `lane-arm-route.test.ts` builds it), and the switch-item act (`POST /api/items/:id/act`, over `buildServer` as
// `switch-item-act.test.ts` builds it). Neutral names (prog-a, lane-a, worker-a).
import { afterEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import Fastify, { type FastifyInstance } from 'fastify';
import { buildServer, type Deps } from '../src/server.js';
import { registerCoordRoutes } from '../src/coord/routes.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { NotifyLog } from '../src/notifylog.js';
import { hashLine, type ScryptParams } from '../src/auth/secret.js';
import { NO_SESSION, type GateDecision } from '../src/auth/gate.js';
import {
  decideLaneArmCoordLive, decideLaneArmPost, laneArmConfirmKey, laneArmRowRefusal, laneArmRowViewOf,
  type LaneArmBaseline, type LaneArmRecordCount,
} from '../src/coord/laneArm.js';
import { decideSwitchItemAct } from '../src/coord/switchItem.js';
import { decideLaneArmStartLane } from '../src/coord/overlordAutoStart.js';
import {
  FLOWS_ENGINE_LANE, LANE_ARM_LANES, LANE_ARM_RECORD_MIN, LANE_ARM_REFUSALS, LANE_ARM_TEXT, WORK_STATE_LANE, type LaneArmLane,
} from '../../shared/lane-arm.js';
import { W1A_ARM_ROWS } from '../src/continuity/quiz.js';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import type { ActorWire } from '../../shared/overlord-identity.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const LANE = 'flows-engine' as const;
const FLOOR = 3;
const EXISTS: LaneArmBaseline = { ok: true, exists: true };
const MISSING: LaneArmBaseline = { ok: true, exists: false };
const counted = (value: number): LaneArmRecordCount => ({ ok: true, value });
const UNCOUNTED: LaneArmRecordCount = { ok: false, detail: 'no table' };
const OPERATOR: ActorWire = { kind: 'operator', subject: 'device-a 0123abcd', issuer: 'account-gate', strength: 'operator' };

const view = (lane: LaneArmLane, choice = 'shadow', updatedAt = 0) =>
  laneArmRowViewOf(lane, { kind: 'row', choice, updatedAt, importedAt: null, imported: null });
const KEY = `${LANE}:shadow:0`;

// ── The deciders ──────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the floor is one named threshold', () => {
  it('LANE_ARM_RECORD_MIN names flows-engine at 3 and no other row', () => {
    expect(FLOWS_ENGINE_LANE).toBe(LANE);
    expect(LANE_ARM_RECORD_MIN).toEqual({ [LANE]: FLOOR });
  });
  it('flows-engine is a card row, next after the work state in the order, ruled by no baseline and no gate', () => {
    // It was last when it landed; the produced clock's row (collaboration 6.1 A) follows it now.
    expect(LANE_ARM_LANES.indexOf(LANE)).toBe(LANE_ARM_LANES.indexOf(WORK_STATE_LANE) + 1);
    expect(W1A_ARM_ROWS).not.toContain(LANE);
  });
});

describe('laneArmRowRefusal: the record floor', () => {
  it('Live is refused shadow-record-short at 0, 1 and 2 recorded sends, with the count read and the floor in the verdict', () => {
    for (const n of [0, 1, 2]) {
      expect(laneArmRowRefusal(LANE, view(LANE), true, EXISTS, counted(n)), `${n} sends`).toEqual({ kind: 'shadow-record-short', count: n, min: FLOOR });
    }
  });
  it('Live passes at 3 and above', () => {
    for (const n of [3, 4, 100]) expect(laneArmRowRefusal(LANE, view(LANE), true, EXISTS, counted(n)), `${n} sends`).toBeNull();
  });
  it('an unreadable count refuses as unreadable, with the reason, and never as zero (shadow-record-short)', () => {
    const v = laneArmRowRefusal(LANE, view(LANE), true, EXISTS, UNCOUNTED);
    expect(v).toEqual({ kind: 'unreadable', detail: `${LANE_ARM_TEXT.recordUnreadable}: no table` });
    expect(v).not.toMatchObject({ kind: 'shadow-record-short' });
  });
  it('Shadow never asks: no count, a short count or an unreadable one all pass', () => {
    for (const r of [counted(0), counted(2), UNCOUNTED]) expect(laneArmRowRefusal(LANE, view(LANE), false, EXISTS, r)).toBeNull();
  });
  it('a row without a floor ignores the count, whatever it is', () => {
    for (const lane of LANE_ARM_LANES.filter((l) => LANE_ARM_RECORD_MIN[l] === undefined && !(W1A_ARM_ROWS as readonly LaneArmLane[]).includes(l))) {
      for (const r of [counted(0), UNCOUNTED]) expect(laneArmRowRefusal(lane, view(lane), true, EXISTS, r), lane).toBeNull();
    }
  });
  it('an unreadable ROW outranks the count, and the baseline is not asked of this row', () => {
    const lost = laneArmRowViewOf(LANE, { kind: 'unreadable', detail: 'disk' });
    expect(laneArmRowRefusal(LANE, lost, true, EXISTS, counted(0))).toEqual({ kind: 'unreadable', detail: 'disk' });
    expect(laneArmRowRefusal(LANE, view(LANE), true, MISSING, counted(3))).toBeNull();
    expect(laneArmRowRefusal(LANE, view(LANE), true, { ok: false, detail: 'locked' }, counted(3))).toBeNull();
  });
});

describe('decideLaneArmPost: the card door\'s decision over the floor', () => {
  const post = (o: { choice?: 'live' | 'shadow'; recorded: LaneArmRecordCount; signedIn?: boolean; confirm?: string; row?: ReturnType<typeof view> }) =>
    decideLaneArmPost({
      request: { lane: LANE, choice: o.choice ?? 'live', ...(o.confirm === undefined ? {} : { confirm: o.confirm }) },
      row: o.row ?? view(LANE), signedIn: o.signedIn ?? true, baseline: EXISTS, recorded: o.recorded,
    });
  it('Live below the floor is shadow-record-short, even with the right confirm key (the floor is asked before the key)', () => {
    for (const n of [0, 1, 2]) {
      expect(post({ recorded: counted(n) }), `${n}`).toEqual({ kind: 'shadow-record-short', count: n, min: FLOOR });
      expect(post({ recorded: counted(n), confirm: KEY }), `${n} with its key`).toEqual({ kind: 'shadow-record-short', count: n, min: FLOOR });
    }
  });
  it('at the floor it goes on to the confirm key, and writes with it', () => {
    expect(post({ recorded: counted(3) })).toMatchObject({ kind: 'confirm' });
    expect(post({ recorded: counted(3), confirm: KEY })).toEqual({ kind: 'write', lane: LANE, choice: 'live' });
  });
  it('an unreadable count refuses as unreadable', () => {
    expect(post({ recorded: UNCOUNTED, confirm: KEY })).toMatchObject({ kind: 'unreadable', detail: expect.stringContaining('no table') });
  });
  it('dark (not signed in) is refused sign-in-unarmed before the count is asked, at any count', () => {
    for (const r of [counted(0), counted(3), UNCOUNTED]) expect(post({ recorded: r, signedIn: false, confirm: KEY })).toEqual({ kind: 'sign-in-unarmed' });
  });
  it('Shadow never asks, whatever the count', () => {
    for (const r of [counted(0), UNCOUNTED]) {
      expect(post({ choice: 'shadow', recorded: r, row: view(LANE, 'live', 5) })).toEqual({ kind: 'write', lane: LANE, choice: 'shadow' });
    }
  });
  it('the refusal text carries the count and the floor as "<n> of 3"', () => {
    expect(LANE_ARM_TEXT.recordShort(2, FLOOR)).toContain('2 of 3');
    expect(LANE_ARM_TEXT.recordShort(0, FLOOR)).toContain('0 of 3');
  });
});

describe('decideSwitchItemAct: the act cannot pass the floor', () => {
  const act = (o: { target?: 'live' | 'shadow'; stored?: string; recorded: LaneArmRecordCount; confirm?: string | null }) =>
    decideSwitchItemAct({
      actor: OPERATOR, action: { lane: LANE, target: o.target ?? 'live' }, row: view(LANE, o.stored ?? 'shadow'),
      baseline: EXISTS, recorded: o.recorded, confirm: o.confirm ?? null,
    });
  it('Live is refused shadow-record-short at 0, 1 and 2, with or without the key', () => {
    for (const n of [0, 1, 2]) {
      expect(act({ recorded: counted(n) }), `${n}`).toEqual({ kind: 'shadow-record-short', count: n, min: FLOOR });
      expect(act({ recorded: counted(n), confirm: KEY }), `${n} with its key`).toEqual({ kind: 'shadow-record-short', count: n, min: FLOOR });
    }
  });
  it('the act\'s verdict is the card door\'s own, for every count it can be handed', () => {
    for (const r of [counted(0), counted(2), counted(3), counted(9), UNCOUNTED]) {
      for (const confirm of [null, KEY]) {
        expect(act({ recorded: r, confirm }), JSON.stringify([r, confirm])).toEqual(decideLaneArmPost({
          request: { lane: LANE, choice: 'live', ...(confirm === null ? {} : { confirm }) }, row: view(LANE), signedIn: true, baseline: EXISTS, recorded: r,
        }));
      }
    }
  });
  it('at 3 it asks the key, then writes', () => {
    expect(act({ recorded: counted(3) })).toMatchObject({ kind: 'confirm' });
    expect(act({ recorded: counted(3), confirm: KEY })).toEqual({ kind: 'write', lane: LANE, choice: 'live' });
  });
  it('an unreadable count refuses as unreadable', () => {
    expect(act({ recorded: UNCOUNTED, confirm: KEY })).toMatchObject({ kind: 'unreadable' });
  });
  it('a row that already reads Live closes the item without asking the count; Shadow is never asked', () => {
    expect(act({ stored: 'live', recorded: counted(0) })).toMatchObject({ kind: 'already' });
    expect(act({ target: 'shadow', stored: 'live', recorded: UNCOUNTED })).toEqual({ kind: 'write', lane: LANE, choice: 'shadow' });
  });
});

describe('the deciders that admit W1a rows only still answer not-w1a for flows-engine, at any count', () => {
  it('decideLaneArmCoordLive (the coordinator\'s quiz Live)', () => {
    for (const r of [counted(0), counted(3), counted(99), UNCOUNTED]) {
      expect(decideLaneArmCoordLive({ lane: LANE, row: view(LANE), baseline: EXISTS, recorded: r, gate: null })).toEqual({ kind: 'not-w1a' });
    }
  });
  it('decideLaneArmStartLane (the Overlord\'s start lane)', () => {
    for (const r of [counted(0), counted(3), counted(99), UNCOUNTED]) {
      expect(decideLaneArmStartLane({
        lane: LANE, row: view(LANE), baseline: EXISTS, recorded: r, ticked: true, spent: false, gate: null,
      })).toEqual({ kind: 'not-w1a' });
    }
  });
  it('their record parameter is still required: a W1a row is not floored, so it passes at zero', () => {
    const lane = W1A_ARM_ROWS[0]!;
    expect(decideLaneArmCoordLive({ lane, row: view(lane), baseline: EXISTS, recorded: counted(0), gate: null })).toEqual({ kind: 'write', lane });
  });
});

// ── The Shadow lanes card's door ──────────────────────────────────────────────────────────────────────────────────────────

const SIGNED_IN: GateDecision = { allow: true, verdict: 'ok', reason: 'session', device: null };
const apps: FastifyInstance[] = [];
let served: FastifyInstance | null = null;
afterEach(async () => {
  vi.restoreAllMocks();
  while (apps.length) await apps.pop()!.close();
  await served?.close();
  served = null;
  removeTmpFixtures();
});

/** One recorded shadow send, as the outcome door writes one at the engine's shadow: its verdict a `send`, entry `shadow`. */
const SEND = 'send worker b bytes=1 missing=none';
function seed(coord: CoordStore, n: number,
  over: { wouldSend?: string; entry?: string; program?: string; blockId?: string; outcome?: string } = {}): void {
  for (let i = 0; i < n; i++) {
    coord.recordFlowOutcome({
      program: over.program ?? 'prog-a', flowId: 1, version: 1, blockId: over.blockId ?? `step-${i}`, outcome: over.outcome ?? 'done', nextBlock: 'build',
      wouldSend: over.wouldSend ?? SEND, byId: 'lane-a', at: 1000 + i, evidence: null, entry: over.entry ?? 'shadow', clientKey: null,
    });
  }
}

const cardSetup = async (o: { auth?: boolean; session?: GateDecision } = {}) => {
  const home = mkTmp('ccrc-lane-arm-record-floor-');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  await notifyLog.load();
  const base = testDeps(home);
  const deps: Deps = { ...base, notifyLog, cfg: { ...base.cfg, authEnabled: o.auth ?? true }, coord };
  const session = o.session ?? SIGNED_IN;
  const app = Fastify();
  registerCoordRoutes(app, deps, new Bus(), () => session, { tmux: deps.tmux, queue: deps.queue, readAsk: async () => null });
  apps.push(app);
  return { app, coord };
};
const cardPost = (app: FastifyInstance, payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/coord/lane-arm', payload });
const LIVE = { lane: LANE, choice: 'live', confirm: KEY };

describe('the Shadow lanes card\'s door: POST /api/coord/lane-arm on flows-engine', () => {
  it('the row is seeded shadow on a fresh database', async () => {
    const { coord } = await cardSetup();
    expect(coord.laneArmSetting(LANE)).toEqual({ kind: 'row', choice: 'shadow', updatedAt: 0, importedAt: null, imported: null });
  });

  it('Live below 3 shadow sends is 409 shadow-record-short with the count and the floor in detail, and writes nothing', async () => {
    for (const n of [0, 1, 2]) {
      const { app, coord } = await cardSetup();
      seed(coord, n);
      const res = await cardPost(app, LIVE);
      expect([res.statusCode, res.json()], `${n} sends`).toEqual([409, { ok: false, error: 'shadow-record-short', detail: LANE_ARM_TEXT.recordShort(n, FLOOR) }]);
      expect((res.json() as { detail: string }).detail).toContain(`${n} of 3`);
      expect(coord.laneArmSetting(LANE)).toMatchObject({ choice: 'shadow', updatedAt: 0 });
    }
  });

  it('the floor is asked before the confirm key: below 3, a Live with no key is shadow-record-short, not confirm-required', async () => {
    const { app, coord } = await cardSetup();
    seed(coord, 2);
    const res = await cardPost(app, { lane: LANE, choice: 'live' });
    expect([res.statusCode, res.json().error]).toEqual([409, 'shadow-record-short']);
  });

  it('only recorded shadow sends count: observations, measures and holds do not', async () => {
    const { app, coord } = await cardSetup();
    seed(coord, 2);
    seed(coord, 1, { wouldSend: 'observe dispatch', entry: 'observe' });
    seed(coord, 1, { wouldSend: 'measure approval', entry: 'measure' });
    seed(coord, 1, { wouldSend: 'none', entry: 'held no-session worker' });
    const res = await cardPost(app, LIVE);
    expect([res.statusCode, res.json().error]).toEqual([409, 'shadow-record-short']);
    expect((res.json() as { detail: string }).detail).toContain('2 of 3');
  });

  // Review 4899 F1: migration 166 gives every older row `entry = 'shadow'`, so only the count's `send ` clause keeps a wave 3b
  // or 4a verdict out. Red when that clause is deleted. This seeds that shape, not an upgrade from version 165.
  it('legacy outcomes with the migration default and a verdict that is not a send are not counted', async () => {
    const { coord } = await cardSetup();
    seed(coord, 1, { wouldSend: 'observe verify', blockId: 'old-1' });
    seed(coord, 1, { wouldSend: 'measure approval', blockId: 'old-2' });
    seed(coord, 1, { wouldSend: 'nothing: gone is not a block', blockId: 'old-3' });
    expect(coord.flowShadowSends()).toEqual({ ok: true, value: 0 });
    seed(coord, 1, { blockId: 'new-1' });
    expect(coord.flowShadowSends()).toEqual({ ok: true, value: 1 });
  });

  // Review 4899 F2: the floor stands for distinct send verdicts the operator has seen. Each case is red on a count of rows.
  it('a report repeated counts once: three rows of one (programme, block, outcome) are one', async () => {
    const { coord } = await cardSetup();
    seed(coord, 3, { blockId: 'same', outcome: 'done' });
    expect(coord.flowShadowSends()).toEqual({ ok: true, value: 1 });
  });

  it('distinct reports count apart, by programme, block and outcome alike, however often each is repeated', async () => {
    const { coord } = await cardSetup();
    for (const o of [{}, { program: 'prog-b' }, { blockId: 'other' }, { outcome: 'again' }]) {
      seed(coord, 2, { blockId: 'same', outcome: 'done', ...o });
    }
    expect(coord.flowShadowSends()).toEqual({ ok: true, value: 4 });
  });

  it('a send verdict Live would hold for a missing value is not counted; one missing only the run id, which Live fills, is', async () => {
    const { coord } = await cardSetup();
    seed(coord, 1, { wouldSend: 'send worker b bytes=1 missing=plan.path', blockId: 'held-1' });
    seed(coord, 1, { wouldSend: 'send worker b bytes=1 missing=run.id,wave.tasks', blockId: 'held-2' });
    expect(coord.flowShadowSends()).toEqual({ ok: true, value: 0 });
    seed(coord, 1, { wouldSend: 'send worker b bytes=1 missing=run.id', blockId: 'fills-1' });
    expect(coord.flowShadowSends()).toEqual({ ok: true, value: 1 });
  });

  it('at 3 it passes the floor: no key asks for it, and the key writes the row Live', async () => {
    const { app, coord } = await cardSetup();
    seed(coord, 3);
    const ask = await cardPost(app, { lane: LANE, choice: 'live' });
    expect([ask.statusCode, ask.json().error, ask.json().confirmKey]).toEqual([409, 'confirm-required', KEY]);
    const res = await cardPost(app, LIVE);
    expect(res.statusCode, res.body).toBe(200);
    expect(coord.laneArmSetting(LANE)).toMatchObject({ choice: 'live' });
    expect(res.json().lanes.find((l: { lane: string }) => l.lane === LANE)).toMatchObject({ stored: 'live', live: true });
  });

  it('sends recorded under another programme count: the floor is the whole record', async () => {
    const { app, coord } = await cardSetup();
    seed(coord, 1, { program: 'prog-a' });
    seed(coord, 1, { program: 'prog-b' });
    seed(coord, 1, { program: 'prog-c' });
    expect((await cardPost(app, LIVE)).statusCode).toBe(200);
  });

  it('a count that cannot be read refuses 503 state-unreadable, never as zero sends', async () => {
    const { app, coord } = await cardSetup();
    seed(coord, 3);
    coord.db.exec('DROP TABLE flow_outcomes');
    const res = await cardPost(app, LIVE);
    expect([res.statusCode, res.json().error]).toEqual([503, 'state-unreadable']);
    expect((res.json() as { detail: string }).detail).toContain(LANE_ARM_TEXT.recordUnreadable);
    expect(coord.laneArmSetting(LANE)).toMatchObject({ choice: 'shadow', updatedAt: 0 });
  });

  it('refused sign-in-unarmed dark and with no session, at any count, and nothing is written', async () => {
    for (const o of [{ auth: false }, { auth: true, session: NO_SESSION }]) {
      for (const n of [0, 3]) {
        const { app, coord } = await cardSetup(o);
        seed(coord, n);
        const res = await cardPost(app, LIVE);
        expect([res.statusCode, res.json()], `${JSON.stringify(o)} ${n}`).toEqual([403, { ok: false, error: 'sign-in-unarmed' }]);
        expect(coord.laneArmSetting(LANE)).toMatchObject({ choice: 'shadow', updatedAt: 0 });
      }
    }
  });

  it('Shadow never asks: a live row goes back to shadow with no record, and with an unreadable one', async () => {
    const { app, coord } = await cardSetup();
    coord.setLaneArm(LANE, 'live', 5);
    coord.db.exec('DROP TABLE flow_outcomes');
    const res = await cardPost(app, { lane: LANE, choice: 'shadow' });
    expect(res.statusCode, res.body).toBe(200);
    expect(coord.laneArmSetting(LANE)).toMatchObject({ choice: 'shadow' });
  });

  it('shadow-record-short is a refusal word of the lane-arm door, answered 409', () => {
    expect(LANE_ARM_REFUSALS).toContain('shadow-record-short');
    expect(REFUSAL_STATUS['shadow-record-short']).toBe(409);
  });
});

// ── The switch-item act ───────────────────────────────────────────────────────────────────────────────────────────────────

const PASS = 'correct horse battery staple';
const FAST: ScryptParams = { n: 1024, r: 8, p: 1, keylen: 32 };
const TOKEN = { 'x-ccrc-mail-token': ID_GATE_TOKEN };

interface Rig { app: FastifyInstance; coord: CoordStore; cookie: string | null }

/** prog-a is claimed by lane-a, with one working run. `armed` writes a passphrase and signs in. */
async function rig(o: { armed?: boolean } = {}): Promise<Rig> {
  const armed = o.armed ?? true;
  const home = mkTmp('ccrc-lane-arm-record-floor-item-');
  for (const id of ['lane-a', 'worker-a']) seedRow(home, id, { project: 'project-a' });
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  if (armed) writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine(PASS, FAST, 1)}\n`, { mode: 0o600 });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const rec = recorder();
  const base = testDeps(home, rec.run);
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  await notifyLog.load();
  const app = await buildServer({ ...base, notifyLog, cfg: { ...base.cfg, authEnabled: armed }, mailToken: ID_GATE_TOKEN, coord }, new Bus());
  served = app;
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
const raised = async (r: Rig, target: 'live' | 'shadow'): Promise<number> => {
  const res = await r.app.inject({
    method: 'POST', url: '/api/programmes/prog-a/items', headers: TOKEN,
    payload: { byId: 'lane-a', byUuid: 'u-lane-a', kind: 'do', neededBy: 'soon', title: 'Set the row', why: 'The lane is ready.', how: [], laneArm: { lane: LANE, target } },
  });
  expect(res.statusCode, res.body).toBe(200);
  return (res.json() as { id: number }).id;
};
const tap = (r: Rig, id: number, body?: unknown) =>
  r.app.inject({ method: 'POST', url: `/api/items/${id}/act`, headers: signedIn(r), ...(body === undefined ? {} : { payload: body as never }) });
const door = (r: Rig, payload: Record<string, unknown>) =>
  r.app.inject({ method: 'POST', url: '/api/coord/lane-arm', headers: signedIn(r), payload });

describe('the switch-item act on flows-engine Live: the same floor, through POST /api/items/:id/act', () => {
  it('below 3 shadow sends the tap is refused shadow-record-short exactly as the card door answers it, and the item stays open', async () => {
    for (const n of [0, 1, 2]) {
      const r = await rig();
      seed(r.coord, n);
      const id = await raised(r, 'live');
      for (const body of [undefined, { confirm: KEY }]) {
        const a = await tap(r, id, body);
        const d = await door(r, { lane: LANE, choice: 'live', ...(body ?? {}) });
        expect([a.statusCode, a.json()], `${n} sends ${JSON.stringify(body)}`)
          .toEqual([409, { ok: false, error: 'shadow-record-short', detail: LANE_ARM_TEXT.recordShort(n, FLOOR) }]);
        expect([a.statusCode, a.json()]).toEqual([d.statusCode, d.json()]);
        expect(r.coord.itemById(id)!.state).toBe('open');
        expect(r.coord.laneArmSetting(LANE)).toMatchObject({ choice: 'shadow', updatedAt: 0 });
      }
    }
  });

  it('at 3 the first tap asks the confirm key, and the confirmed tap writes the row Live and closes the item', async () => {
    const r = await rig();
    seed(r.coord, 3);
    const id = await raised(r, 'live');
    const ask = await tap(r, id);
    expect([ask.statusCode, ask.json().error, ask.json().confirmKey]).toEqual([409, 'confirm-required', KEY]);
    const res = await tap(r, id, { confirm: KEY });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, switched: true, item: { id, state: 'done' } });
    expect(r.coord.laneArmSetting(LANE)).toMatchObject({ choice: 'live' });
  });

  it('a count that cannot be read refuses the tap as the door does, 503 state-unreadable', async () => {
    const r = await rig();
    seed(r.coord, 3);
    const id = await raised(r, 'live');
    r.coord.db.exec('DROP TABLE flow_outcomes');
    const a = await tap(r, id, { confirm: KEY });
    const d = await door(r, LIVE);
    expect([a.statusCode, a.json().error]).toEqual([503, 'state-unreadable']);
    expect([a.statusCode, a.json()]).toEqual([d.statusCode, d.json()]);
    expect(r.coord.itemById(id)!.state).toBe('open');
  });

  it('a Shadow item is one tap, and never asks the record', async () => {
    const r = await rig();
    r.coord.setLaneArm(LANE, 'live', 5);
    const id = await raised(r, 'shadow');
    const res = await tap(r, id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, switched: true });
    expect(r.coord.laneArmSetting(LANE)).toMatchObject({ choice: 'shadow' });
  });

  it('is refused while sign-in is dark (auth-off), at any count, and nothing moves', async () => {
    const r = await rig({ armed: false });
    seed(r.coord, 3);
    const id = await raised(r, 'live');
    const res = await tap(r, id, { confirm: KEY });
    expect(res.json().error).toBe('auth-off');
    expect(r.coord.laneArmSetting(LANE)).toMatchObject({ choice: 'shadow', updatedAt: 0 });
    expect(r.coord.itemById(id)!.state).toBe('open');
  });
});

// A reader of the card's own key text: the key a Live binds is the row's stored choice and write time.
describe('the confirm key the record-floor cases use', () => {
  it('is the one laneArmConfirmKey makes for a fresh flows-engine row', () => {
    expect(laneArmConfirmKey(view(LANE))).toBe(KEY);
  });
});
