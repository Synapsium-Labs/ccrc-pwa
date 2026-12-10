// Overlord auto-start PR 3, fix round 2 (review 4992; spec §3.2.1 C86 and C87, Figure 14): the start lane's recovery of a bound
// body on the back-off and the ceiling (F1: a restart that fails, or a body that dies within 2 hours of an ok one, is a failed
// start), nothing counted while the switch is off (F2), and the one push of the item a stop raises (F3). Each case runs the
// real pass (`overlordStartPass.ts#startPassOf`) over `overlordStartPassRig.ts`: a real store on a fixture coord db, never the
// live HOME, one pass a call at the rig's clock.
import { afterEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { startPassOf } from '../src/coord/overlordStartPass.js';
import type { OverlordBodyState } from '../src/coord/overlordDesignation.js';
import type { ItemReachOf } from '../src/coord/pushOutboxStore.js';
import { itemBoundOf, type SenderDeps } from '../src/pushSender.js';
import type { ResponseStamp } from '../../shared/responses.js';
import { fakeTime } from './fakeTime.js';
import { pushSeam } from './pushSeam.js';
import { MIN, ON, T0, autoRow, bindOld, closeRigs, passRig, send, type PassRig } from './overlordStartPassRig.js';

afterEach(async () => { await closeRigs(); });

const HOUR = 60 * MIN;
const UP: OverlordBodyState = { kind: 'up' };
const STOPPED: OverlordBodyState = { kind: 'gone', cause: 'stopped' };
const listOf = (v: unknown): number[] => JSON.parse(String(v)) as number[];
const items = (db: DatabaseSync) =>
  db.prepare("SELECT id, title, neededBy, state FROM operator_items WHERE program = 'overlord' ORDER BY id").all() as { id: number; title: string; neededBy: string; state: string }[];
const outbox = (db: DatabaseSync) => db.prepare('SELECT sourceKind, sourceId, state FROM push_outbox ORDER BY id').all();

/** The Overlord bound to the rig's old id with its body read from `state`, and one pass of the lane at a given time. */
async function boundRig(state: { value: OverlordBodyState }): Promise<{ g: PassRig; at: (t: number, reach?: ItemReachOf) => ReturnType<ReturnType<typeof startPassOf>> }> {
  const g = await passRig({ act: true, bodyState: () => state.value });
  bindOld(g.r);
  const pass = startPassOf(g.deps);
  return { g, at: (t, reach) => { g.clock.t = t; return pass(reach); } };
}
/** Every ensure of the body refused: each restart fails at its ensure. */
const refuseEnsure = (g: PassRig): void => {
  (g.body as { ensure: unknown }).ensure = async () => { g.calls.push('ensure'); return { ok: false, detail: 'the body could not be started' }; };
};
/** The watcher's item reach, as `pushSender.ts#itemBoundOf` builds it: a push service that records, and a response stamp. */
const reachRig = (): { sent: unknown[]; itemReach: ItemReachOf } => {
  const seam = pushSeam();
  const stamp: ResponseStamp = { boot: { kind: 'measured', epoch: 3 }, restore: { kind: 'unmeasured' } };
  const deps: SenderDeps = { push: seam.push, time: fakeTime({ wallMs: T0 }).ports, responseStamp: () => stamp };
  return { sent: seam.sent, itemReach: (item) => itemBoundOf(deps, item, 'reach') };
};

describe('F1: a restart that fails is a failed start, on the back-off and the 24-hour ceiling (C86, C87)', () => {
  it('a restart refused on every call waits 5 minutes, then 30, and the third stops the lane `ceiling`, inside the six-a-day cap', async () => {
    const { g, at } = await boundRig({ value: STOPPED });
    refuseEnsure(g);
    expect(await at(T0)).toMatchObject({ verdict: { word: 'restart' }, acted: { act: 'restart', ok: false } });
    expect(autoRow(g.r)).toMatchObject({ backoffCount: 1, nextTryAt: T0 + 5 * MIN, stopped: null });
    expect(listOf(autoRow(g.r)?.['failedStarts'])).toEqual([T0]);
    expect(await at(T0 + MIN)).toMatchObject({ verdict: { word: 'backing-off', until: T0 + 5 * MIN }, acted: { act: 'none' } });
    expect(await at(T0 + 5 * MIN)).toMatchObject({ verdict: { word: 'restart' }, acted: { act: 'restart', ok: false } });
    expect(autoRow(g.r)).toMatchObject({ backoffCount: 2, nextTryAt: T0 + 35 * MIN, stopped: null });
    expect(await at(T0 + 34 * MIN)).toMatchObject({ verdict: { word: 'backing-off' }, acted: { act: 'none' } });
    expect(await at(T0 + 35 * MIN)).toMatchObject({ verdict: { word: 'restart' }, acted: { act: 'restart', ok: false } });
    expect(autoRow(g.r)).toMatchObject({ backoffCount: 3, stopped: 'ceiling' });
    expect(listOf(autoRow(g.r)?.['failedStarts'])).toEqual([T0, T0 + 5 * MIN, T0 + 35 * MIN]);
    // the recoveries the intents counted stand beside the failed starts: three of the six
    expect(listOf(autoRow(g.r)?.['recoveries'])).toEqual([T0, T0 + 5 * MIN, T0 + 35 * MIN]);
    expect(await at(T0 + 36 * MIN)).toMatchObject({ verdict: { word: 'failed', stop: 'ceiling' }, acted: { act: 'none' } });
    expect(g.calls.filter((c) => c === 'ensure')).toHaveLength(3);
  });

  it('a body that dies within 2 hours of an ok restart is a failed start, though it had lived for hours before', async () => {
    const state: { value: OverlordBodyState } = { value: UP };
    const { g, at } = await boundRig(state);
    expect(await at(T0)).toMatchObject({ verdict: { word: 'live' } });
    expect(autoRow(g.r)).toMatchObject({ wentLiveAt: T0 });
    state.value = STOPPED;
    expect(await at(T0 + 3 * HOUR)).toMatchObject({ verdict: { word: 'restart' }, acted: { act: 'restart', ok: true } });
    // the ok restart is the body's go-live; the death 3 hours after the first one counted nothing
    expect(autoRow(g.r)).toMatchObject({ wentLiveAt: T0 + 3 * HOUR, backoffCount: 0 });
    expect(listOf(autoRow(g.r)?.['failedStarts'])).toEqual([]);
    state.value = UP;
    expect(await at(T0 + 3 * HOUR + MIN)).toMatchObject({ verdict: { word: 'live' } });
    state.value = STOPPED;
    expect(await at(T0 + 3 * HOUR + 10 * MIN)).toMatchObject({ verdict: { word: 'restart' }, acted: { act: 'none', why: 'backing-off' } });
    expect(listOf(autoRow(g.r)?.['failedStarts'])).toEqual([T0 + 3 * HOUR + 10 * MIN]);
    expect(autoRow(g.r)).toMatchObject({ backoffCount: 1, nextTryAt: T0 + 3 * HOUR + 15 * MIN });
  });

  it('the 2-hour edge: a body that stays live for 2 hours after an ok restart, then dies, is not a failed start', async () => {
    const state: { value: OverlordBodyState } = { value: STOPPED };
    const { g, at } = await boundRig(state);
    expect(await at(T0)).toMatchObject({ acted: { act: 'restart', ok: true } });
    state.value = UP;
    expect(await at(T0 + MIN)).toMatchObject({ verdict: { word: 'live' } });
    state.value = STOPPED;
    expect(await at(T0 + 2 * HOUR)).toMatchObject({ acted: { act: 'restart', ok: true } });
    expect(listOf(autoRow(g.r)?.['failedStarts'])).toEqual([]);
  });
});

describe('F2: with the switch off the lane counts nothing, stores no stop and raises no item (Figure 14)', () => {
  it('three early deaths while off count nothing; switched on again, the lane starts from a clean count and restarts', async () => {
    const state: { value: OverlordBodyState } = { value: UP };
    const { g, at } = await boundRig(state);
    expect((await send(g.r, { state: 'off' })).statusCode).toBe(200);
    for (let n = 0; n < 3; n += 1) {
      state.value = UP;
      expect(await at(T0 + n * 10 * MIN)).toMatchObject({ verdict: { word: 'consent-off' }, acted: { act: 'none' } });
      state.value = STOPPED;
      expect(await at(T0 + n * 10 * MIN + MIN)).toMatchObject({ verdict: { word: 'consent-off' }, acted: { act: 'none' } });
    }
    expect(autoRow(g.r)).toMatchObject({ cause: 'consent-off', stopped: null, backoffCount: 0, nextTryAt: null, failedItemId: null });
    expect(listOf(autoRow(g.r)?.['failedStarts'])).toEqual([]);
    expect(items(g.r.db)).toEqual([]);
    expect(g.calls).toEqual([]);
    expect((await send(g.r, ON)).statusCode).toBe(200);
    expect(await at(T0 + HOUR)).toMatchObject({ verdict: { word: 'restart' }, acted: { act: 'restart', ok: true } });
    expect(autoRow(g.r)).toMatchObject({ stopped: null, backoffCount: 0 });
    expect(listOf(autoRow(g.r)?.['failedStarts'])).toEqual([]);
    expect(items(g.r.db)).toEqual([]);
  });

  it('CONTROL: the same three early deaths with the switch on stop the lane `ceiling` and raise its one item', async () => {
    const state: { value: OverlordBodyState } = { value: UP };
    const { g, at } = await boundRig(state);
    // ensure refused, so the lane's own restarts do not move the count between the deaths
    refuseEnsure(g);
    for (let n = 0; n < 3; n += 1) {
      state.value = UP;
      await at(T0 + n * 40 * MIN);
      state.value = STOPPED;
      await at(T0 + n * 40 * MIN + MIN);
    }
    expect(autoRow(g.r)).toMatchObject({ stopped: 'ceiling' });
    expect(items(g.r.db)).toHaveLength(1);
  });
});

describe('F3: the item a stop raises pushes once (C86: "It pushes once")', () => {
  it('a lane that recovered a body and then stopped `failed` writes exactly one push, and none on later passes', async () => {
    const { g, at } = await boundRig({ value: STOPPED });
    refuseEnsure(g);
    const { itemReach } = reachRig();
    for (const t of [T0, T0 + 5 * MIN, T0 + 35 * MIN]) await at(t, itemReach);
    expect(autoRow(g.r)).toMatchObject({ stopped: 'ceiling' });
    const its = items(g.r.db);
    expect(its).toMatchObject([{ neededBy: 'blocking', state: 'open' }]);
    const id = its[0]!.id;
    expect(autoRow(g.r)).toMatchObject({ failedItemId: id });
    expect(outbox(g.r.db)).toEqual([{ sourceKind: 'item', sourceId: id, state: 'pending' }]);
    for (const t of [T0 + 36 * MIN, T0 + 37 * MIN, T0 + 2 * HOUR]) {
      expect(await at(t, itemReach)).toMatchObject({ verdict: { word: 'failed', stop: 'ceiling' } });
    }
    expect(items(g.r.db)).toHaveLength(1);
    expect(outbox(g.r.db)).toHaveLength(1);
  });

  it('a pass given no reach (a script, a test) still raises the item and writes no push', async () => {
    const { g, at } = await boundRig({ value: STOPPED });
    refuseEnsure(g);
    for (const t of [T0, T0 + 5 * MIN, T0 + 35 * MIN]) await at(t);
    expect(items(g.r.db)).toHaveLength(1);
    expect(outbox(g.r.db)).toEqual([]);
  });
});
