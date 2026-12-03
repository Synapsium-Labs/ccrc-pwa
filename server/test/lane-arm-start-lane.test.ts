// The start lane's Live on one lane (Overlord spec §3.2.1, C85; plan `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md`
// Task 11): the decider, beside the card's and the coordinator's on their shared rule. The writer's cases (the spent marks across
// passes, the consent actor) are in the store's describe below once its tables exist.
import { describe, expect, it } from 'vitest';
import { ANCHOR_SLOT_LANE, CONTINUITY_LANE, ROSTER_CARD_LANE, type LaneArmLane } from '../../shared/lane-arm.js';
import { decideLaneArmStartLane } from '../src/coord/overlordAutoStart.js';
import { laneArmRowViewOf, type LaneArmBaseline, type LaneArmRead } from '../src/coord/laneArm.js';

const row = (choice: string, lane: LaneArmLane = CONTINUITY_LANE) =>
  laneArmRowViewOf(lane, { kind: 'row', choice, updatedAt: 1, importedAt: null, imported: null }, null);
const UNREADABLE: LaneArmRead = { kind: 'unreadable', detail: 'disk' };
const HAS: LaneArmBaseline = { ok: true, exists: true };
const base = { lane: CONTINUITY_LANE, row: row('shadow'), baseline: HAS, ticked: true, spent: false, gate: null } as const;

describe('decideLaneArmStartLane (C85)', () => {
  it('writes a ticked, unspent W1a lane in shadow once the baseline exists', () => {
    expect(decideLaneArmStartLane(base)).toEqual({ kind: 'write', lane: CONTINUITY_LANE });
    expect(decideLaneArmStartLane({ ...base, lane: ANCHOR_SLOT_LANE, row: row('shadow', ANCHOR_SLOT_LANE) })).toEqual({ kind: 'write', lane: ANCHOR_SLOT_LANE });
  });
  it('a lane already live is marked spent and not written', () => {
    expect(decideLaneArmStartLane({ ...base, row: row('live') })).toEqual({ kind: 'mark-spent', lane: CONTINUITY_LANE });
  });
  it('refuses a lane the record did not tick, and a spent lane', () => {
    expect(decideLaneArmStartLane({ ...base, ticked: false })).toEqual({ kind: 'not-ticked' });
    expect(decideLaneArmStartLane({ ...base, spent: true })).toEqual({ kind: 'spent' });
    expect(decideLaneArmStartLane({ ...base, row: row('live'), spent: true })).toEqual({ kind: 'spent' });
  });
  it('waits for the baseline, and refuses an unreadable baseline as unreadable, never as missing', () => {
    expect(decideLaneArmStartLane({ ...base, baseline: { ok: true, exists: false } })).toEqual({ kind: 'baseline-missing' });
    expect(decideLaneArmStartLane({ ...base, baseline: { ok: false, detail: 'locked' } })).toMatchObject({ kind: 'unreadable' });
  });
  it('refuses an unreadable row, a row whose gate stands, and a row that is not W1a', () => {
    expect(decideLaneArmStartLane({ ...base, row: laneArmRowViewOf(CONTINUITY_LANE, UNREADABLE, null) })).toEqual({ kind: 'unreadable', detail: 'disk' });
    expect(decideLaneArmStartLane({ ...base, gate: 'not yet' })).toEqual({ kind: 'gated', reason: 'not yet' });
    expect(decideLaneArmStartLane({ ...base, lane: ROSTER_CARD_LANE, row: row('shadow', ROSTER_CARD_LANE) })).toEqual({ kind: 'not-w1a' });
  });
});
