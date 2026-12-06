// C86's lift by Retire and the switch off (Overlord spec §3.2.1, C86; plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr3.md`
// Task 7; D-9343 the lift clears the lists, D-9346 the lift is the repair of a damaged row). Over the consent rig
// (`overlordConsentRig.ts`): the consent door's `off` lifts in its own transaction (a refused `off` lifts nothing), Retire over a
// consent already off lifts in a transaction of its own, Try again's fence stands, and a row the reader cannot parse reads again.
import { describe, it, expect, afterEach, afterAll } from 'vitest';
import { autoStartRowRead } from '../src/coord/overlordConsentStore.js';
import { recordLaneBoot } from '../src/coord/overlordAutoStartStore.js';
import { OVERLORD_PROJECT } from '../../shared/overlord-designation.js';
import { consentRig, type ConsentRig } from './overlordConsentRig.js';
import { removeTmpFixtures } from './tmpHelpers.js';

const rigs: ConsentRig[] = [];
afterEach(async () => { for (const r of rigs.splice(0)) await r.close(); });
afterAll(() => removeTmpFixtures());
const rig = async (): Promise<ConsentRig> => { const r = await consentRig(); rigs.push(r); return r; };

const NOW = 1_800_000_000_000;
const SET = { pools: ['pool-a'], untagged: false };
const ON = { state: 'on', model: 'opus', accountPools: SET, lanes: ['continuity'] };
const OFF = { state: 'off' };
const consentDoor = (r: ConsentRig, payload: object) => r.app.inject({ method: 'POST', url: '/api/overlord/auto-start', payload });
const retire = (r: ConsentRig) => r.app.inject({ method: 'DELETE', url: '/api/overlord/designate' });
const lane = (r: ConsentRig): Record<string, unknown> => r.db.prepare('SELECT * FROM overlord_autostart WHERE id = 1').get() as Record<string, unknown>;
const itemState = (r: ConsentRig, id: number): unknown => (r.db.prepare('SELECT state FROM operator_items WHERE id = ?').get(id) as { state: string } | undefined)?.state;

/** A lane row holding `stopped`, both lists, a wait and the item the lane raised on it, and a consumed Try again. */
function seedStop(r: ConsentRig, stopped: 'ceiling' | 'recoveries' | 'third'): number {
  expect(recordLaneBoot(r.db, 4, NOW)).toEqual([]);
  const item = r.coord.raiseItem({
    program: OVERLORD_PROJECT, runId: null, raisedBy: 'ccrc', kind: 'do', title: 'stopped', why: 'w', how: ['h'], options: null,
    neededBy: 'soon', soonLabel: 'automatic start', secretSlot: null, operatorClass: 'O4',
  }, NOW, 'ccrc');
  r.db.prepare(
    "UPDATE overlord_autostart SET failedStarts = '[1,2,3]', recoveries = '[4,5]', backoffCount = 3, nextTryAt = ?, digest = 'd1', stopped = ?, "
    + "tryAgainConsumedAt = ?, lastOutcome = 'failed', failedItemId = ? WHERE id = 1",
  ).run(NOW + 60_000, stopped, NOW - 5, item);
  return item;
}
const LIFTED = { failedStarts: '[]', recoveries: '[]', backoffCount: 0, nextTryAt: null, stopped: null, failedItemId: null };

describe('the switch off lifts the lane\'s stops in its own transaction (D-9343)', () => {
  for (const stopped of ['ceiling', 'recoveries', 'third'] as const) {
    it(`a stored ${stopped} with its lists, wait and item is lifted by the off; Try again's fence and the last words stand`, async () => {
      const r = await rig();
      expect((await consentDoor(r, ON)).statusCode).toBe(200);
      const item = seedStop(r, stopped);
      expect((await consentDoor(r, OFF)).statusCode).toBe(200);
      expect(lane(r)).toMatchObject({ ...LIFTED, tryAgainConsumedAt: NOW - 5, lastOutcome: 'failed', digest: 'd1' });
      expect(itemState(r, item)).toBe('done');
    });
  }

  it('a refused off lifts nothing', async () => {
    const r = await rig();
    expect((await consentDoor(r, ON)).statusCode).toBe(200);
    const item = seedStop(r, 'ceiling');
    const before = lane(r);
    r.journal.refuse = 'journal-append';
    expect((await consentDoor(r, OFF)).statusCode).not.toBe(200);
    expect(lane(r)).toEqual(before);
    expect(itemState(r, item)).toBe('open');
  });

  it('an on lifts nothing', async () => {
    const r = await rig();
    expect((await consentDoor(r, ON)).statusCode).toBe(200);
    seedStop(r, 'ceiling');
    const before = lane(r);
    expect((await consentDoor(r, { ...ON, lanes: [] })).statusCode).toBe(200);
    expect(lane(r)).toMatchObject({ stopped: before['stopped'], failedStarts: before['failedStarts'] });
  });
});

describe('Retire lifts (D-9343)', () => {
  it('Retire from a consent on writes the off, which lifts', async () => {
    const r = await rig();
    expect((await consentDoor(r, ON)).statusCode).toBe(200);
    const item = seedStop(r, 'recoveries');
    expect((await retire(r)).statusCode).toBe(200);
    expect(lane(r)).toMatchObject(LIFTED);
    expect(itemState(r, item)).toBe('done');
  });

  it('Retire over a consent already off lifts in a transaction of its own', async () => {
    const r = await rig();
    expect((await consentDoor(r, ON)).statusCode).toBe(200);
    expect((await consentDoor(r, OFF)).statusCode).toBe(200);
    const item = seedStop(r, 'ceiling');
    const moves = r.journal.seen.length;
    expect((await retire(r)).statusCode).toBe(200);
    expect(r.journal.seen.slice(moves).filter((m) => m.kind === 'authority-consent')).toEqual([]);
    expect(lane(r)).toMatchObject(LIFTED);
    expect(itemState(r, item)).toBe('done');
  });
});

describe('the lift is the repair of a damaged row (D-9346)', () => {
  it('a row the reader cannot parse is rewritten by the off and reads again', async () => {
    const r = await rig();
    expect((await consentDoor(r, ON)).statusCode).toBe(200);
    seedStop(r, 'ceiling');
    r.db.prepare("UPDATE overlord_autostart SET failedStarts = 'not json', gate = 'nope' WHERE id = 1").run();
    expect(autoStartRowRead(r.db).kind).toBe('unreadable');
    expect((await consentDoor(r, OFF)).statusCode).toBe(200);
    expect(autoStartRowRead(r.db)).toMatchObject({ kind: 'row', counts: { failedStarts: [], stopped: null, tryAgainConsumedAt: null }, gate: null });
  });

  it('Retire repairs it too', async () => {
    const r = await rig();
    expect((await consentDoor(r, ON)).statusCode).toBe(200);
    expect((await consentDoor(r, OFF)).statusCode).toBe(200);
    seedStop(r, 'ceiling');
    r.db.prepare("UPDATE overlord_autostart SET recoveries = '[\"x\"]' WHERE id = 1").run();
    expect((await retire(r)).statusCode).toBe(200);
    expect(autoStartRowRead(r.db).kind).toBe('row');
  });
});
