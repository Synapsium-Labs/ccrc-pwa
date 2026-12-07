// The ask list on Waiting on you (collaboration spec 2026-12-01 §4.3; plan `docs/superpowers/plans/2026-12-04-overlord-collab-ask-list.md`
// Task 7): an item's view carries the class it was raised with and its proof, an ask's row the class it shows (`askClass`), and
// the view the counts by class (`classMix`, D-9322). Over `buildServer` and a fixture coord.db, sign-in dark, as
// `answer-mark-routes.test.ts`'s ask arm reads it.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { Bus } from '../src/bus.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { RaiseItemInput } from '../src/coord/ledgersStore.js';
import type { WaitingView } from '../../shared/ledgers.js';
import { ASK_OPERATOR_PRINCIPAL } from '../../shared/api.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const HOUR = 3_600_000;

let app: FastifyInstance | null = null;
afterEach(async () => { await app?.close(); app = null; removeTmpFixtures(); });

interface Rig { app: FastifyInstance; coord: CoordStore; runA: number }
async function rig(): Promise<Rig> {
  const home = mkTmp('ccrc-ask-class-views-');
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  seedRow(home, 'lane-a');
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const base = testDeps(home, recorder().run);
  app = await buildServer({ ...base, cfg: { ...base.cfg, authEnabled: false }, mailToken: ID_GATE_TOKEN, coord }, new Bus());
  const runA = (coord.openRun({ program: 'prog-a', title: 'PROG-A', project: 'project-a', wave: 1, waveOf: null, claimedBy: 'lane-a' }) as { id: number }).id;
  return { app, coord, runA };
}

const item = (r: Rig, over: Partial<RaiseItemInput> = {}): number => r.coord.raiseItem({
  program: 'prog-a', runId: r.runA, raisedBy: 'lane-a', kind: 'decide', title: 'a decide item', why: 'w', how: [],
  options: ['main', 'release'], recommended: 0, recommendedWhy: 'Main is what ships.', neededBy: 'soon', soonLabel: null,
  secretSlot: null, ...over,
}, Date.now() - HOUR);

/** An ask row as the store holds it, in one of the listed shapes; each on its own child, so each is its child's newest row. */
let children = 0;
const ask = (r: Rig, o: {
  state: 'released' | 'declined' | 'answered'; releaseReason?: string | null; releaseClass?: string | null;
  releaseClassProof?: string | null;
}): number => {
  const at = Date.now() - HOUR;
  children += 1;
  return Number(r.coord.db.prepare(
    'INSERT INTO asks (at, childId, parentId, runId, askKey, askAt, dialogId, question, options, state, releasedAt, releaseReason, '
    + "releaseClass, releaseClassProof, answeredBy, answeredAt) VALUES (?, ?, 'lane-a', ?, 'k1', 1, 'd', 'Which base?', '[]', ?, ?, ?, ?, ?, ?, ?)",
  ).run(at, `lane-a-child-${children}`, r.runA, o.state, at, o.releaseReason ?? null, o.releaseClass ?? null,
    o.releaseClassProof ?? null, o.state === 'answered' ? ASK_OPERATOR_PRINCIPAL : null, o.state === 'answered' ? at : null).lastInsertRowid);
};

const waitingView = async (r: Rig): Promise<WaitingView> => {
  const res = await r.app.inject({ method: 'GET', url: '/api/waiting' });
  expect(res.statusCode, res.body).toBe(200);
  return (res.json() as { waiting: WaitingView }).waiting;
};
const askClassOf = (v: WaitingView, id: number): string | undefined =>
  [...(v.asks ?? []), ...(v.asksCleared ?? [])].find((a) => a.id === id)?.askClass;

describe('an item\'s view carries its class', () => {
  it('a stated class with its proof, unclassed, and nothing for an item from before the column', async () => {
    const r = await rig();
    const o8 = item(r, { operatorClass: 'O8', classProof: 'goals line 3' });
    const shadow = item(r, { operatorClass: 'unclassed' });
    const old = item(r);
    const v = await waitingView(r);
    const view = (id: number) => v.items.find((i) => i.id === id)!;
    expect(view(o8)).toMatchObject({ operatorClass: 'O8', classProof: 'goals line 3' });
    expect(view(shadow)).toMatchObject({ operatorClass: 'unclassed' });
    expect(view(shadow)).not.toHaveProperty('classProof');
    expect(view(old)).not.toHaveProperty('operatorClass');
    expect(view(old)).not.toHaveProperty('classProof');
  });
});

describe('an ask\'s row carries the class it shows', () => {
  it('R7: a lapsed ask (released, no mint reason) shows unchecked', async () => {
    const r = await rig();
    const id = ask(r, { state: 'released' });
    expect(askClassOf(await waitingView(r), id)).toBe('unchecked');
  });
  it('an ask minted released shows unchecked (D-9319)', async () => {
    const r = await rig();
    const id = ask(r, { state: 'released', releaseReason: 'parent-not-live' });
    expect(askClassOf(await waitingView(r), id)).toBe('unchecked');
  });
  it('a declined ask shows the class its parent stored, and no label from before the column', async () => {
    const r = await rig();
    const o2 = ask(r, { state: 'declined', releaseClass: 'O2' });
    const shadow = ask(r, { state: 'declined', releaseClass: 'unclassed' });
    const old = ask(r, { state: 'declined' });
    const v = await waitingView(r);
    expect([askClassOf(v, o2), askClassOf(v, shadow), askClassOf(v, old)]).toEqual(['O2', 'unclassed', undefined]);
  });
  it('an answered ask shows its stored class, or unchecked when it has none', async () => {
    const r = await rig();
    const o3 = ask(r, { state: 'answered', releaseClass: 'O3' });
    const lapsed = ask(r, { state: 'answered' });
    const v = await waitingView(r);
    expect([askClassOf(v, o3), askClassOf(v, lapsed)]).toEqual(['O3', 'unchecked']);
  });
  // Fix round 1 (review 4907 F1, D-9314): the proof its parent released it with rides the row, as an item's does.
  it('a declined O8 ask carries its reservation and an answered O7 ask its proof; any other class carries none', async () => {
    const r = await rig();
    const o8 = ask(r, { state: 'declined', releaseClass: 'O8', releaseClassProof: 'goals line 3' });
    const o7 = ask(r, { state: 'answered', releaseClass: 'O7', releaseClassProof: 'the flag is read by a box I cannot see' });
    const o2 = ask(r, { state: 'declined', releaseClass: 'O2' });
    const v = await waitingView(r);
    const row = (id: number) => [...(v.asks ?? []), ...(v.asksCleared ?? [])].find((a) => a.id === id)!;
    expect(row(o8)).toMatchObject({ askClass: 'O8', askClassProof: 'goals line 3' });
    expect(row(o7)).toMatchObject({ askClass: 'O7', askClassProof: 'the flag is read by a box I cannot see' });
    expect(row(o2)).not.toHaveProperty('askClassProof');
  });
  it('a word a newer build stored shows unknown, never as no label', async () => {
    const r = await rig();
    // Not `none`: that is a stated word since delegated rulings PR 2 (D-9355). `O9` is in no build's vocabulary yet.
    const id = ask(r, { state: 'declined', releaseClass: 'O9' });
    expect(askClassOf(await waitingView(r), id)).toBe('unknown');
  });
});

describe('the counts by class (D-9322)', () => {
  it('counts every row shown, open, cleared and asks, and the marked could-answer ones', async () => {
    const r = await rig();
    const a = item(r, { operatorClass: 'O1' });
    item(r, { operatorClass: 'O1' });
    const cleared = item(r, { operatorClass: 'O5' });
    r.coord.db.prepare("UPDATE operator_items SET state = 'done', closedAt = ? WHERE id = ?").run(Date.now() - HOUR, cleared);
    item(r);
    const lapsed = ask(r, { state: 'released' });
    for (const [kind, id] of [['item', a], ['ask', lapsed]] as const) {
      const res = await r.app.inject({ method: 'POST', url: '/api/answer-marks', payload: { kind, id, mark: 'could-answer', value: true } });
      expect(res.statusCode, res.body).toBe(200);
    }
    expect((await waitingView(r)).classMix).toEqual({
      O1: { shown: 2, couldAnswer: 1, unmeasured: 0 },
      O5: { shown: 1, couldAnswer: 0, unmeasured: 0 },
      unchecked: { shown: 1, couldAnswer: 1, unmeasured: 0 },
    });
  });
  it('a failed read of the marks counts its rows unmeasured, never marked', async () => {
    const r = await rig();
    const a = item(r, { operatorClass: 'O1' });
    await r.app.inject({ method: 'POST', url: '/api/answer-marks', payload: { kind: 'item', id: a, mark: 'could-answer', value: true } });
    r.coord.db.exec('DROP TABLE answer_marks');
    expect((await waitingView(r)).classMix).toEqual({ O1: { shown: 1, couldAnswer: 0, unmeasured: 1 } });
  });
  it('with no row that carries a class, the counts are empty, not absent', async () => {
    const r = await rig();
    item(r);
    expect((await waitingView(r)).classMix).toEqual({});
  });
  it('a failed read of the asks leaves the counts absent, never zero', async () => {
    const r = await rig();
    item(r, { operatorClass: 'O1' });
    r.coord.db.exec('ALTER TABLE asks RENAME TO asks_moved');
    const v = await waitingView(r);
    expect(v.asks).toBeUndefined();
    expect(v).not.toHaveProperty('classMix');
  });
});
